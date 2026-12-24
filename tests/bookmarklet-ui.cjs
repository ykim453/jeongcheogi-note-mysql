// Exercise the actual javascript: link in a fresh Edge context. All external
// requests are intercepted, and the two source pages use only invented data.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = (process.env.TEST_BASE_URL || 'http://127.0.0.1:5197').replace(/\/$/, '');
const notebook = page => page.evaluate(() => JSON.parse(localStorage.getItem('jeongcheogi-note-v1')));
const cbt = {
  url: 'https://www.comcbt.com/cbt/page/15337/',
  id: '2022-01:1', save: '.jeongcheogi-save', stem: '#cbt-stem',
  prompt: '두 상자에 공이 3개씩 있다. 공은 모두 몇 개인가?',
  options: ['3', '6', '9', '12'], answer: 2,
};
const kok = {
  url: 'https://gichulkok.com/jeongbo-cheori-gisa/2022-1/study',
  id: 'gichulkok-2022-1:1', save: '.jeongcheogi-kok-save button', stem: '#q-1-stem',
  prompt: '세 접시에 과자가 4개씩 있다. 과자는 모두 몇 개인가?',
  options: ['4', '8', '12', '16'], answer: 3,
};
const fixtures = new Map([
  [cbt.url, `<h1>정보처리기사 필기 기출문제 2022년 1회</h1>
    <table><tr><td><table id="cbt-stem"><tr><td>1.</td><td>${cbt.prompt}</td></tr></table>
    ${cbt.options.map((value, i) => `<table><tr><td>${i + 1}.</td><td>${value}</td></tr></table>`).join('')}
    <span id="jungdabcolor1">${cbt.answer}</span>
    <a href="/cbt/problem/15337/1/">개별보기</a></td></tr></table>`],
  [kok.url, `<article aria-labelledby="q-1-stem"><h2 id="q-1-stem">${kok.prompt}</h2>
    <ol aria-label="보기">${kok.options.map((value, i) =>
      `<li><button aria-label="${i + 1}번"><span class="q-text">${value}</span></button></li>`).join('')}</ol>
    <button id="reveal" onclick="document.querySelectorAll('ol button')[2].setAttribute('aria-label','3번, 정답')">정답 보기</button></article>`],
]);

async function activate(page, exam, href) {
  await page.goto(exam.url);
  // Let the browser parse and execute the full encoded URL, without eval.
  await page.locator('#bookmark').evaluate((link, url) => { link.href = url; }, href);
  await page.locator('#bookmark').click();
  const save = page.locator(exam.save);
  await save.waitFor();
  await page.locator('#bookmark').click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await save.count(), 1, 'Repeated activation must not duplicate controls');
  assert.ok(await save.evaluate((node, selector) =>
    !!(node.compareDocumentPosition(document.querySelector(selector)) & Node.DOCUMENT_POSITION_FOLLOWING),
  exam.stem), 'Save control must precede the question');
  if (exam === kok) await page.locator('#reveal').click();
}

async function capture(page, exam) {
  // noopener windows need not report an opener to Playwright.
  const [review] = await Promise.all([
    page.context().waitForEvent('page'),
    page.locator(exam.save).click(),
  ]);
  await review.waitForURL(base + '/#review');
  await review.locator('#question-heading').waitFor();
  assert.equal(await review.locator('#question-heading').innerText(), exam.prompt);
  assert.equal(await review.locator('[data-choice]').count(), 4);
  const { bank } = await notebook(review);
  assert.deepEqual(bank[exam.id].options, exam.options);
  assert.equal(bank[exam.id].answer, exam.answer);
  return review;
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    context.setDefaultTimeout(12000);
    const errors = [];
    context.on('page', page => page.on('pageerror', err => errors.push(err.message)));
    await context.route('**/*', route => {
      const url = route.request().url();
      if (new URL(url).origin === new URL(base).origin) return route.continue();
      if (!fixtures.has(url)) return route.abort();
      return route.fulfill({ contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><meta charset="utf-8"><a id="bookmark">즐겨찾기</a>${fixtures.get(url)}` });
    });
    const library = await context.newPage();
    await library.goto(base + '/#library');
    const link = library.locator('#cbt-bookmark');
    await link.waitFor();
    assert.ok(await link.evaluate(node => node.draggable));
    const href = await link.getAttribute('href');
    assert.match(href, /^javascript:/);
    const links = await library.locator('a[href]').evaluateAll(nodes => nodes.map(node => node.href));
    const kokLinks = links.filter(url => /^https:\/\/gichulkok\.com\/jeongbo-cheori-gisa\/202[0-6]-[1-4]\/study\/?$/.test(url));
    const cbtLinks = links.filter(url => /^https:\/\/www\.comcbt\.com\/cbt\/page\/\d+\/$/.test(url));
    assert.equal(new Set(kokLinks).size, 21);
    assert.equal(new Set(cbtLinks).size, 8);
    assert.ok(kokLinks.includes(kok.url) && cbtLinks.includes(cbt.url));
    assert.ok(kokLinks.every(url => links.includes(url.replace(/study\/?$/, '1'))));
    assert.ok(await library.locator('#source-catalog a').evaluateAll(nodes =>
      nodes.every(link => link.target === '_blank' && link.relList.contains('noopener'))));
    await link.click();
    await library.locator('#bookmark-dialog').waitFor();
    await library.keyboard.press('Escape');
    await library.locator('[data-year="2022"]').click();
    assert.equal(await library.locator('#source-catalog article').count(), 3);
    assert.equal(await library.locator('#source-catalog a[href*="comcbt.com"]').count(), 2);

    const source = await context.newPage();
    await activate(source, cbt, href);
    const first = await capture(source, cbt);
    const memo = '나중에 다시 확인할 계산식';
    await first.locator('#memo-input').fill(memo);
    await first.locator('#save-memo').click();
    await first.locator(`[data-choice="${cbt.answer}"]`).click();
    await first.locator('#check-answer').click();
    const previous = (await notebook(first)).records[cbt.id];
    assert.equal(previous.memo, memo);
    assert.equal(previous.review, 'done');
    await first.close();
    await library.locator('[data-round-review="2022-01"]').click();
    await library.locator('#question-heading').waitFor();
    assert.equal(await library.locator('#question-heading').innerText(), cbt.prompt);
    await library.locator('[data-nav="library"]').click();

    // Identical round and number from a separate provider must not collide.
    await activate(source, kok, href);
    const second = await capture(source, kok);
    const saved = await notebook(second);
    assert.deepEqual(saved.records[cbt.id], previous);
    assert.equal(saved.records[kok.id].review, 'pending');
    await second.close();

    await activate(source, cbt, href);
    const reopened = await capture(source, cbt);
    assert.equal(await reopened.locator('#memo-input').inputValue(), memo);
    const final = await notebook(reopened);
    assert.equal(final.records[cbt.id].review, 'done');
    assert.equal(final.records[cbt.id].answered, true);
    assert.equal(Object.keys(final.bank).length, 2);
    assert.deepEqual(errors, []);
    console.log('PASS bookmarklet · 21 기출콕 + 8 CBT · direct review · memo and history preserved');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
