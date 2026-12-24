// Run against a local or deployed build in a fresh, isolated browser profile.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:5198';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const waitFor = async predicate => {
    for (let i = 0; i < 60; i++) { if (await predicate()) return; await page.waitForTimeout(100); }
    throw new Error('Timed out waiting for UI condition');
  };
  const snapshot = () => page.evaluate(() => JSON.parse(localStorage.getItem('jeongcheogi-note-v1') || '{}'));
  const showLibrary = async () => {
    await page.locator('[data-nav="practice"]').click();
    await page.locator('#practice-library-title').waitFor();
  };
  try {
    await page.goto(base + '/#practice');
    await page.locator('#practice-library-title').waitFor();
    assert.equal(await page.locator('#exam-catalog > article').count(), 21);
    const catalog = await (await context.request.get(base + '/api/catalog')).json();
    assert.equal(catalog.originalPracticeCount, 2100);
    const all = [];
    for (const round of catalog.rounds) {
      const rows = await (await context.request.get(base + '/api/practice/' + round.id)).json();
      assert.equal(rows.length, 100);
      for (let subject = 0; subject < 5; subject++) assert.equal(rows.filter(q => q.subject === subject).length, 20);
      all.push(...rows);
    }
    assert.equal(new Set(all.map(q => q.id)).size, 2100);
    assert.equal(new Set(all.map(q => q.stem)).size, 2100);
    assert.equal((await context.request.get(base + '/api/practice/unknown')).status(), 404);
    await page.locator('[data-year="2020"]').click();
    assert.equal(await page.locator('#exam-catalog > article').count(), 3);
    const questions = all.filter(q => q.exam === 'original-2020-12');
    await page.locator('#exam-catalog [data-original-round="2020-12"]').first().click();
    await page.locator('#question-heading').waitFor();
    assert.equal(await page.locator('#question-heading').innerText(), questions[0].stem);
    assert.deepEqual(await snapshot(), {});
    await page.locator(`[data-choice="${questions[0].answer}"]`).click();
    assert.deepEqual(await snapshot(), {});
    await page.locator('#check-answer').click();
    assert.equal((await snapshot()).records[questions[0].id].answered, true);
    assert.equal(await page.locator('#review-count').innerText(), '0');
    await page.locator('#next-question').click();
    await page.locator(`[data-choice="${questions[1].answer % 4 + 1}"]`).click();
    await page.locator('#check-answer').click();
    assert.equal((await snapshot()).records[questions[1].id].review, 'pending');
    assert.equal(await page.locator('#review-count').innerText(), '0');
    await page.locator('#memo-input').fill('독립 UI 검증 메모');
    await page.locator('#save-memo').click();
    await page.locator('[data-nav="review"]').click();
    await page.locator(`[data-review="${questions[1].id}"]`).click();
    assert.equal(await page.locator('#memo-input').inputValue(), '독립 UI 검증 메모');
    await page.locator(`[data-choice="${questions[1].answer}"]`).click();
    await page.locator('#check-answer').click();
    assert.equal((await snapshot()).records[questions[1].id].review, 'done');
    assert.equal(await page.locator('#review-count').innerText(), '1');
    await page.locator('#next-question').click();
    await page.locator('[data-review-filter="done"]').click();
    await page.locator(`[data-review="${questions[1].id}"]`).click();
    await page.locator(`[data-choice="${questions[1].answer}"]`).click();
    await page.locator('#check-answer').click();
    assert.equal(await page.locator('#review-count').innerText(), '1');
    await page.reload();
    await page.locator('[data-review-filter="done"]').click();
    assert.equal(await page.locator(`[data-review="${questions[1].id}"]`).count(), 1);
    assert.equal((await snapshot()).records[questions[1].id].memo, '독립 UI 검증 메모');
    await showLibrary();
    await page.locator('[data-year="all"]').click();
    assert.ok((await page.locator('[data-exam-round="2020-1"]').getAttribute('class')).includes('has-answered'));
    const roundId = '2026-03';
    for (let subject = 0; subject < 5; subject++) {
      await page.goto(`${base}/#practice/${roundId}/${subject}`);
      await page.reload();
      await page.locator('#question-heading').waitFor();
      const q = all.find(q => q.exam === `original-${roundId}` && q.subject === subject);
      assert.equal(await page.locator('#question-heading').innerText(), q.stem);
      assert.ok((await page.locator('.question .row.between').first().innerText()).includes('/ 20'));
    }
    // Manually added questions count only after answer confirmation, including daily de-duplication.
    const last = all.filter(q => q.exam === `original-${roundId}` && q.subject === 4);
    await page.locator('[data-save-original]').click();
    assert.equal(await page.locator('#review-count').innerText(), '1');
    for (let i = 0; i < 20; i++) {
      await page.locator(`[data-choice="${last[i].answer}"]`).click();
      await page.locator('#check-answer').click();
      await page.locator('#next-question').click();
    }
    assert.ok((await page.locator('#content').innerText()).includes('20문제 중 20문제'));
    assert.equal(await page.locator('#review-count').innerText(), '2');
    // Failed and cancelled loads must not replace a later page.
    await showLibrary();
    await page.route('**/api/practice/2024-01*', route => route.abort());
    await page.locator('#exam-catalog [data-original-round="2024-01"]').first().click();
    await page.getByRole('heading', { name: '문제를 불러오지 못했어요' }).waitFor();
    await page.unroute('**/api/practice/2024-01*');
    await page.getByRole('button', { name: '다시 시도', exact: true }).click();
    await page.locator('#question-heading').waitFor();
    await showLibrary();
    let release;
    const barrier = new Promise(resolve => { release = resolve; });
    await page.route('**/api/practice/2024-02*', async route => { await barrier; await route.continue(); });
    await page.locator('#exam-catalog [data-original-round="2024-02"]').first().click();
    await page.locator('[data-nav="review"]').click();
    release();
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#page-title').innerText(), '오답노트');
    assert.equal(await page.locator('#question-heading').count(), 0);
    await page.unroute('**/api/practice/2024-02*');
    await showLibrary();
    const output = process.env.QA_OUTPUT;
    if (output) {
      await fs.mkdir(output, { recursive: true });
      await page.screenshot({ path: path.join(output, 'library-desktop.png'), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (output) await page.screenshot({ path: path.join(output, 'library-mobile.png'), fullPage: true });
    await page.locator('#exam-catalog [data-original-round="2026-03"]').first().click();
    await page.locator('#question-heading').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (output) await page.screenshot({ path: path.join(output, 'question-mobile.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS: 21 rounds / 2,100 questions, lazy loading, all five subjects, scoring, memo persistence, review counts, daily de-duplication, failure/retry, navigation race, desktop/mobile layout.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
