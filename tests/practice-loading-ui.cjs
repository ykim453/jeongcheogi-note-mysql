// Local by default. Every case uses an isolated browser context and only public GETs.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');

const base = (process.env.TEST_BASE_URL || 'http://127.0.0.1:5198').replace(/\/$/, '');
const cacheName = 'jeongcheogi-practice-v1';
const notebookKey = 'jeongcheogi-note-v1';
const round = '2024-03';
const roundPattern = new RegExp('/api/practice/' + round + '(?:\\?|$)');

async function waitFor(predicate, label, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Timed out: ' + label);
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

const storageSnapshot = page => page.evaluate(() => ({ ...localStorage }));
const questionShown = page => page.locator('#question-heading').waitFor({ state: 'visible', timeout: 12000 });

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results = [];
  try {
    const setup = await browser.newContext();
    const script = await (await setup.request.get(base + '/app.js')).text();
    const versionMatch = /const practiceVersion\s*=\s*"([^"]+)"/.exec(script);
    assert.ok(versionMatch, 'Server build must expose its practice content version');
    const version = versionMatch[1];
    const apiUrl = base + '/api/practice/' + round + '?v=' + encodeURIComponent(version);
    const fixtureResponse = await setup.request.get(apiUrl);
    assert.equal(fixtureResponse.status(), 200);
    const fixture = await fixtureResponse.json();
    assert.equal(fixture.length, 100);
    await setup.close();

    async function runCase(name, callback, initScript) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      context.setDefaultTimeout(12000);
      if (initScript) await context.addInitScript(initScript);
      const errors = [];
      context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
      const page = await context.newPage();
      const started = Date.now();
      try {
        const metrics = await callback({ context, page, apiUrl, version, fixture });
        assert.deepEqual(errors, [], 'Uncaught application errors');
        results.push({ name, passed: true, milliseconds: Date.now() - started, ...metrics });
        console.log('PASS ' + name);
      } finally {
        await context.close();
      }
    }

    async function putCache(page, url, rows, name = cacheName) {
      await page.evaluate(async ({ name, url, rows }) => {
        const cache = await caches.open(name);
        await cache.put(url, new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } }));
      }, { name, url, rows });
    }

    async function cachedRows(page, url) {
      return page.evaluate(async ({ name, url }) => {
        const response = await (await caches.open(name)).match(url);
        return response ? response.json() : null;
      }, { name: cacheName, url });
    }

    await runCase('intent, focus, and subject click share one request', async ({ page, fixture }) => {
      const gate = deferred();
      let requests = 0;
      await page.route(roundPattern, async route => {
        requests++;
        await gate.promise;
        await route.fulfill({ json: fixture });
      });
      try {
        await page.goto(base + '/#practice');
        await page.locator('#practice-library-title').waitFor();
        const before = await storageSnapshot(page);
        const allButton = page.locator('#exam-catalog [data-original-round="' + round + '"]').first();
        await allButton.hover();
        await waitFor(() => requests === 1, 'intent prefetch starts');
        await allButton.focus();
        const card = page.locator('#exam-catalog article:has([data-original-round="' + round + '"])');
        await card.locator('summary').click();
        await card.locator('[data-practice-subject="2"]').click();
        await page.locator('#practice-load-message').waitFor();
        assert.equal(requests, 1);
        gate.resolve();
        await questionShown(page);
        assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture.find(q => q.number === 41).stem.trim());
        assert.equal(requests, 1);
        assert.deepEqual(await storageSnapshot(page), before, 'Prefetch and opening a round must not create personal records');
      } finally { gate.resolve(); }
    });

    await runCase('persistent cache survives reload without a practice API request', async ({ context, page, apiUrl, fixture }) => {
      let initialRequests = 0;
      await page.route(roundPattern, async route => {
        initialRequests++;
        await route.fulfill({ json: fixture });
      });
      await page.goto(base + '/#practice/' + round + '/all');
      await questionShown(page);
      assert.equal(initialRequests, 1);
      await waitFor(async () => (await cachedRows(page, apiUrl))?.length === 100, 'asynchronous cache write completes');
      const before = await storageSnapshot(page);
      await page.unroute(roundPattern);
      let blockedRequests = 0;
      await page.route('**/api/practice/**', async route => { blockedRequests++; await route.abort(); });
      // Keep this timing focused on the explicit cache read, independent of prefetch.
      await context.addInitScript(() => Object.defineProperty(navigator, 'connection', {
        configurable: true, value: { saveData: true, effectiveType: '4g' },
      }));
      await page.evaluate(() => history.replaceState(null, '', '#practice'));
      const reloadStarted = Date.now();
      await page.reload();
      await page.locator('#practice-library-title').waitFor();
      const shellReloadMilliseconds = Date.now() - reloadStarted;
      const clickStarted = Date.now();
      await page.locator('#exam-catalog [data-original-round="' + round + '"]').first().click();
      await questionShown(page);
      const cachedClickMilliseconds = Date.now() - clickStarted;
      assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture[0].stem.trim());
      assert.equal(blockedRequests, 0, 'Cache hit must not make a round API request');
      assert.deepEqual(await storageSnapshot(page), before);
      return { shellReloadMilliseconds, cachedClickMilliseconds, practiceApiRequestsAfterReload: blockedRequests };
    });

    await runCase('duplicate question IDs in cached data are discarded and repaired', async ({ page, apiUrl, fixture }) => {
      await page.goto(base + '/#review');
      await page.locator('#page-title').waitFor();
      const corrupt = fixture.map(q => ({ ...q }));
      corrupt[1] = { ...corrupt[0] };
      await putCache(page, apiUrl, corrupt);
      let requests = 0;
      await page.route(roundPattern, async route => { requests++; await route.fulfill({ json: fixture }); });
      await page.goto(base + '/?loading-test=corrupt#practice/' + round + '/all');
      await questionShown(page);
      assert.equal(requests, 1);
      await waitFor(async () => {
        const rows = await cachedRows(page, apiUrl);
        return rows?.length === 100 && new Set(rows.map(q => q.id)).size === 100;
      }, 'corrupt cache replaced with validated questions');
      assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture[0].stem.trim());
    });

    await runCase('CacheStorage unavailable falls back to network', async ({ page, fixture }) => {
      let requests = 0;
      await page.route(roundPattern, async route => { requests++; await route.fulfill({ json: fixture }); });
      await page.goto(base + '/#practice/' + round + '/all');
      await questionShown(page);
      assert.equal(requests, 1);
      assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture[0].stem.trim());
      assert.deepEqual(await storageSnapshot(page), {});
    }, () => {
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        get() { throw new DOMException('Cache storage is unavailable for this test', 'SecurityError'); },
      });
    });

    await runCase('stale version is ignored while notebook, backup, and unrelated cache survive', async ({ page, apiUrl, fixture }) => {
      await page.goto(base + '/#review');
      await page.locator('#page-title').waitFor();
      const staleUrl = base + '/api/practice/' + round + '?v=stale-test-version';
      const stale = fixture.map(q => ({ ...q, stem: 'STALE VERSION ' + q.stem }));
      await putCache(page, staleUrl, stale);
      const unrelatedCache = 'unrelated-app-test-cache';
      await putCache(page, base + '/preserved-test-resource', [{ preserved: true }], unrelatedCache);
      const personal = {
        bank: { 'private:test': { id: 'private:test', exam: 'private', title: '개인 문제', number: 1, subject: 0,
          stem: '내가 저장한 문제', options: ['첫째', '둘째', '셋째', '넷째'], answer: 2 } },
        records: { 'private:test': { memo: '지워지면 안 되는 메모', answered: true, review: 'pending', updatedAt: 42 } },
        studyHistory: {},
      };
      await page.evaluate(({ key, personal }) => {
        localStorage.setItem(key, JSON.stringify(personal));
        localStorage.setItem(key + ':reset-backup', JSON.stringify({ ...personal, backup: true }));
        localStorage.setItem('unrelated-setting', 'preserve');
      }, { key: notebookKey, personal });
      const before = await storageSnapshot(page);
      let requests = 0;
      await page.route(roundPattern, async route => { requests++; await route.fulfill({ json: fixture }); });
      await page.goto(base + '/?loading-test=version#practice/' + round + '/all');
      await questionShown(page);
      assert.equal(requests, 1, 'A cached different version must not be reused');
      assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture[0].stem.trim());
      await waitFor(async () => (await cachedRows(page, apiUrl))?.length === 100, 'current version stored');
      assert.deepEqual(await storageSnapshot(page), before, 'Personal data and reset backup must be byte-for-byte unchanged');
      assert.equal(await page.evaluate(async name => {
        const response = await (await caches.open(name)).match('/preserved-test-resource');
        return Boolean(response && (await response.json())[0].preserved);
      }, unrelatedCache), true);
    });

    await runCase('storage events preserve loading view and slow-server message', async ({ context, page, fixture }) => {
      const gate = deferred();
      let requests = 0;
      await page.route(roundPattern, async route => {
        requests++;
        await gate.promise;
        await route.fulfill({ json: fixture });
      });
      try {
        await page.goto(base + '/#practice/' + round + '/all');
        await page.locator('#practice-load-message').waitFor();
        await waitFor(() => requests === 1, 'held practice request');
        await page.evaluate(() => {
          window.__practiceTestStorageEvents = 0;
          addEventListener('storage', () => window.__practiceTestStorageEvents++);
        });
        const writer = await context.newPage();
        await writer.goto(base + '/#review');
        await writer.evaluate(key => localStorage.setItem(key, JSON.stringify({ bank: {}, records: {}, studyHistory: {}, testMarker: true })), notebookKey);
        await waitFor(() => page.evaluate(() => window.__practiceTestStorageEvents > 0), 'actual cross-tab storage event');
        assert.equal(await page.locator('#practice-load-message').count(), 1, 'Loading must not turn back into the catalog');
        assert.equal(await page.locator('#practice-library-title').count(), 0);
        await waitFor(async () => (await page.locator('#practice-load-message').innerText()).includes('1분'), 'slow-server guidance after five seconds', 8000);
        await page.bringToFront();
        gate.resolve();
        await questionShown(page);
        assert.equal(requests, 1);
        assert.equal((await page.locator('#question-heading').innerText()).trim(), fixture[0].stem.trim());
      } finally { gate.resolve(); }
    });

    await runCase('failed shared request can be retried', async ({ page, fixture }) => {
      let requests = 0;
      await page.route(roundPattern, async route => {
        requests++;
        if (requests === 1) await route.fulfill({ status: 503, json: { error: 'temporary test failure' } });
        else await route.fulfill({ json: fixture });
      });
      await page.goto(base + '/#practice/' + round + '/all');
      await page.getByRole('heading', { name: '문제를 불러오지 못했어요', exact: true }).waitFor();
      await page.getByRole('button', { name: '다시 시도', exact: true }).click();
      await questionShown(page);
      assert.equal(requests, 2, 'Rejected in-flight entry must be removed');
    });

    console.log(JSON.stringify({ base, version, cases: results.length, results }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
