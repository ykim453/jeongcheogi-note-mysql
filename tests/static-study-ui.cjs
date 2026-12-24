// The static app must remain usable with every dynamic API unavailable.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = (process.env.TEST_BASE_URL || 'http://127.0.0.1:5197').replace(/\/$/, '');
const round = '2026-03';
const notebook = page => page.evaluate(() => JSON.parse(localStorage.getItem('jeongcheogi-note-v1') || '{}'));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
function waitSignal(promise, label) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out: ' + label)), 12000);
  })]).finally(() => clearTimeout(timer));
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results = {};
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    const apiRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/api/**', route => {
      apiRequests.push(route.request().url());
      return route.abort();
    });
    const started = Date.now();
    await page.goto(base + '/#practice');
    await page.locator('#practice-library-title').waitFor();
    results.initialLibraryMilliseconds = Date.now() - started;
    assert.equal(await page.locator('#exam-catalog > article').count(), 21);
    const scriptPath = await page.locator('script[src^="/assets/app."]').getAttribute('src');
    assert.match(scriptPath, /^\/assets\/app\.[a-f0-9]{64}\.js$/);
    const script = await (await context.request.get(base + scriptPath)).text();
    const version = /const practiceVersion\s*=\s*"([a-f0-9]{64})"/.exec(script)?.[1];
    assert.ok(version, 'Static build exposes its immutable practice version');
    const response = await context.request.get(`${base}/practice/${version}/${round}.json`);
    assert.equal(response.status(), 200);
    const questions = await response.json();
    assert.equal(questions.length, 100);
    for (let subject = 0; subject < 5; subject++)
      assert.equal(questions.filter(q => q.subject === subject).length, 20);
    await page.waitForTimeout(700); // Include the delayed first-round prefetch.
    assert.deepEqual(apiRequests, [], 'Opening and prefetching must not wake the API server');
    assert.deepEqual(await notebook(page), {}, 'Prefetch is not a study record');
    await page.locator(`#exam-catalog [data-original-round="${round}"]`).first().click();
    await page.locator('#question-heading').waitFor();
    assert.equal(await page.locator('#question-heading').innerText(), questions[0].stem);
    assert.equal(await page.locator('[role="progressbar"]').getAttribute('aria-valuemax'), '100');
    assert.equal(await page.locator('#ask-form').isVisible(), true, 'AI form is available before connecting');
    await page.locator(`[data-choice="${questions[0].answer}"]`).click();
    await page.locator('#check-answer').click();
    assert.ok((await page.locator('.feedback').innerText()).includes(questions[0].explanation));
    await page.locator('#next-question').click();
    await page.locator(`[data-choice="${questions[1].answer % 4 + 1}"]`).click();
    await page.locator('#check-answer').click();
    assert.equal((await notebook(page)).records[questions[1].id].review, 'pending');
    await page.locator('#memo-input').fill('API 없이 저장한 메모');
    await page.locator('#save-memo').click();
    await page.locator('[data-nav="review"]').click();
    await page.locator(`[data-review="${questions[1].id}"]`).click();
    assert.equal(await page.locator('#memo-input').inputValue(), 'API 없이 저장한 메모');
    await page.locator(`[data-choice="${questions[1].answer}"]`).click();
    await page.locator('#check-answer').click();
    assert.equal((await notebook(page)).records[questions[1].id].review, 'done');
    assert.equal(await page.locator('#review-count').innerText(), '1');
    await page.reload();
    await page.locator('[data-review-filter="done"]').click();
    await page.locator(`[data-review="${questions[1].id}"]`).click();
    assert.equal(await page.locator('#memo-input').inputValue(), 'API 없이 저장한 메모');
    for (let subject = 0; subject < 5; subject++) {
      await page.goto(`${base}/#practice/${round}/${subject}`);
      await page.waitForFunction(stem => document.getElementById('question-heading')?.textContent === stem, questions[subject * 20].stem);
      assert.equal(await page.locator('#question-heading').innerText(), questions[subject * 20].stem);
      assert.equal(await page.locator('[role="progressbar"]').getAttribute('aria-valuemax'), '20');
    }
    assert.deepEqual(apiRequests, [], 'Normal study, notes, and review require no dynamic API');
    assert.deepEqual(errors, []);
    results.studyWithoutApi = '21 rounds, 100-question round, five 20-question subjects, grading, explanations, memo and review reload passed';
    await context.close();

    // AI connects only on submission; failed wake-up is retryable and pending
    // requests retain the question/selection that was visible when submitted.
    const aiContext = await browser.newContext();
    const aiPage = await aiContext.newPage();
    const aiErrors = [];
    aiPage.on('pageerror', error => aiErrors.push(error.message));
    const retryStarted = deferred();
    const releaseRetry = deferred();
    const receivedPost = deferred();
    let getCount = 0;
    let postCount = 0;
    let payload;
    await aiContext.route('**/api/**', async route => {
      const request = route.request();
      assert.equal(new URL(request.url()).pathname, '/api/tutor');
      if (request.method() === 'GET') {
        getCount++;
        if (getCount === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        retryStarted.resolve();
        await releaseRetry.promise;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: true, provider: 'gemini' }) });
      }
      assert.equal(request.method(), 'POST');
      postCount++;
      payload = request.postDataJSON();
      receivedPost.resolve();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: '첫 문제에 대한 검증 응답' }) });
    });
    await aiPage.goto(`${base}/#practice/${round}/all`);
    await aiPage.locator('#question-heading').waitFor();
    assert.equal(getCount, 0);
    assert.equal(postCount, 0);
    const selected = questions[0].answer % 4 + 1;
    await aiPage.locator(`[data-choice="${selected}"]`).click();
    await aiPage.locator('#ask-input').fill('첫 문제를 설명해줘');
    await aiPage.locator('#send-question').click();
    await aiPage.waitForFunction(() => !document.getElementById('send-question')?.disabled && document.getElementById('ai-status')?.textContent);
    assert.equal(await aiPage.locator('#ai-status').innerText(), 'AI 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    assert.equal(await aiPage.locator('#ask-input').inputValue(), '첫 문제를 설명해줘');
    assert.equal(await aiPage.locator('#send-question').isEnabled(), true);
    assert.equal(postCount, 0);
    await aiPage.locator('#send-question').click();
    await waitSignal(retryStarted.promise, 'AI connection retry');
    await aiPage.locator(`[data-choice="${questions[0].answer}"]`).click();
    await aiPage.locator('#check-answer').click();
    await aiPage.locator('#next-question').click();
    assert.equal(await aiPage.locator('#question-heading').innerText(), questions[1].stem);
    releaseRetry.resolve();
    await waitSignal(receivedPost.promise, 'AI question submission');
    assert.equal(payload.question.stem, questions[0].stem);
    assert.equal(payload.question.selected, selected);
    assert.equal(payload.question.answer, null);
    assert.equal(payload.message, '첫 문제를 설명해줘');
    assert.equal((await aiPage.locator('#chatlog').innerText()).includes('첫 문제에 대한 검증 응답'), false);
    await aiPage.locator('[data-nav="practice"]').click();
    await aiPage.locator(`#exam-catalog [data-original-round="${round}"]`).first().click();
    await aiPage.getByText('첫 문제에 대한 검증 응답', { exact: false }).waitFor();
    assert.equal(getCount, 2);
    assert.equal(postCount, 1);
    assert.deepEqual(aiErrors, []);
    results.lazyAiRetry = 'No startup API, failed connect retry, and submitted question context preserved';
    await aiContext.close();
    console.log('PASS ' + JSON.stringify(results));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
