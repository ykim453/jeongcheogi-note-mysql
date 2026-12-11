// Two isolated localhost origins exercise the production migration component.
// No production server, user profile, external API, or remote record is accessed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(path.join(__dirname, '../Client/migration.js'), 'utf8');
const key = 'jeongcheogi-note-v1';
const backupKey = `${key}:reset-backup`;
const empty = () => ({ bank: {}, records: {}, studyHistory: {} });
let legacyOrigin, staticOrigin;
const servers = [];
const bundleSources = [];

async function fixture(kind) {
  const upstream = kind === 'static' ? (process.env.TEST_STATIC_BASE_URL || 'http://127.0.0.1:5197') : (process.env.TEST_LEGACY_BASE_URL || 'http://127.0.0.1:5198');
  if (!['127.0.0.1', 'localhost'].includes(new URL(upstream).hostname)) throw new Error('Migration tests require local upstreams, never production');
  const htmlResponse = await fetch(upstream);
  assert.equal(htmlResponse.status, 200, `${kind} local server must be running`);
  const originalHtml = await htmlResponse.text();
  const scriptMatch = /<script src="([^"]+)" defer><\/script>/.exec(originalHtml);
  assert.ok(scriptMatch, 'App entry script exists');
  const originalScript = await (await fetch(new URL(scriptMatch[1], upstream))).text();
  const hasBundledMigration = originalScript.includes('// Explicit, origin-bound transfer');
  if (!hasBundledMigration && process.env.MIGRATION_ALLOW_SOURCE_INJECTION !== '1') throw new Error(`${kind} published bundle must include migration.js; rebuild before testing`);
  bundleSources.push({ kind, script: scriptMatch[1], migration: hasBundledMigration ? 'published-bundle' : 'development-source-injection' });
  const server = http.createServer(async (req, res) => {
    try {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/migration-fixture.js') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      let script = originalScript.replace(/const studyLegacyOrigin\s*=\s*"[^"]+";/, `const studyLegacyOrigin=${JSON.stringify(legacyOrigin)};`).replace(/const studyStaticSiteOrigin\s*=\s*"[^"]+";/, `const studyStaticSiteOrigin=${JSON.stringify(staticOrigin)};`);
      // Exercise published bytes unchanged except the two test origins. A source-only
      // development fallback must be explicitly enabled and never duplicates a bundle.
      if (!hasBundledMigration) {
        const insertion = script.lastIndexOf('})();');
        assert.ok(insertion >= 0, 'App bundle has an enclosing IIFE');
        script = script.slice(0, insertion) + migration + '\n})();';
      }
      assert.equal(script.split('// Explicit, origin-bound transfer').length - 1, 1, 'Exactly one migration component');
      res.end(script);
    } else if (req.url === '/' || req.url.startsWith('/?')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(originalHtml.replace(scriptMatch[0], '<script src="/migration-fixture.js" defer></script>'));
    } else {
      const response = await fetch(new URL(req.url, upstream));
      res.statusCode = response.status;
      res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
      res.end(Buffer.from(await response.arrayBuffer()));
    }
    } catch (error) { res.statusCode = 500; res.end(String(error.message)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

async function seed(page, origin, notebook, backup = null, documents = []) {
  await page.goto(origin);
  await page.locator('#study-migration-open').waitFor();
  await page.evaluate(async ({ key, backupKey, notebook, backup, documents }) => {
    if (notebook !== null) localStorage.setItem(key, typeof notebook === 'string' ? notebook : JSON.stringify(notebook));
    if (backup !== null) localStorage.setItem(backupKey, JSON.stringify(backup));
    if (!documents.length) return;
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('jeongcheogi-documents', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      for (const item of documents) tx.objectStore('files').put({ name: item.name, blob: new Blob([item.text], { type: item.type || 'application/pdf' }) }, item.id);
    });
    db.close();
  }, { key, backupKey, notebook, backup, documents });
}

const read = page => page.evaluate(({ key, backupKey }) => ({ notebook: localStorage.getItem(key), backup: localStorage.getItem(backupKey), all: { ...localStorage } }), { key, backupKey });
async function files(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('jeongcheogi-documents', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readonly'), result = [];
      const request = tx.objectStore('files').openCursor();
      request.onsuccess = () => { const cursor = request.result; if (cursor) { result.push({ key: cursor.key, value: cursor.value }); cursor.continue(); } };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return Promise.all(rows.map(async row => ({ id: row.key, name: row.value.name, type: row.value.blob.type, text: await row.value.blob.text() })));
  });
}
async function popupFrom(page, selector = '#study-migration-open') {
  const promise = page.waitForEvent('popup');
  await page.locator(selector).click();
  const popup = await promise;
  await popup.waitForLoadState('domcontentloaded');
  return popup;
}
async function finished(page) {
  await page.waitForFunction(() => /옮겼어요|옮길 기록이 없어요/.test(document.getElementById('study-migration-status')?.textContent || ''), { timeout: 15000 });
}
async function failed(page, fragment) {
  await page.waitForFunction(fragment => document.getElementById('study-migration-status')?.classList.contains('error') && document.getElementById('study-migration-status').textContent.includes(fragment), fragment);
  assert.equal(await page.locator('#study-migration-retry').isVisible(), true);
}

(async () => {
  legacyOrigin = await fixture('legacy');
  staticOrigin = await fixture('static');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results = [];
  async function test(name, run) {
    const context = await browser.newContext();
    context.setDefaultTimeout(12000);
    const errors = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    try {
      await run(context);
      assert.deepEqual(errors, [], 'No uncaught browser errors');
      results.push({ name, status: 'PASS' });
      console.log(`PASS ${name}`);
    } catch (error) { if (errors.length) console.error('Browser errors:', errors); throw error; }
    finally { await context.close(); }
  }
  try {
    await test('push merges both notebooks, histories and source blobs without deleting source', async context => {
      const source = await context.newPage(), target = await context.newPage();
      const original = { bank: { a: { id: 'a', stem: '이전 문제', documentId: 'doc-a' }, b: { id: 'b', stem: '공통 문제', subject: 0 }, c: { id: 'c', stem: '타임스탬프 같음' } }, records: { a: { memo: '원본 새 메모', updatedAt: 300, review: 'done' }, b: { memo: '원본 옛 메모', updatedAt: 100, answered: true, review: 'pending' }, c: { memo: '원본 동일 시각', updatedAt: 200 } }, studyHistory: { '2026-12-01': { reviewed: { a: { questionId: 'a', answeredAt: 300, correct: true }, b: { questionId: 'b', answeredAt: 100, correct: false }, c: { questionId: 'c', answeredAt: 200, correct: false } } } } };
      const existing = { bank: { a: { id: 'a', stem: '새 사이트 옛 문제', documentId: 'doc-a' }, d: { id: 'd', stem: '새 사이트 전용' } }, records: { a: { memo: '새 사이트 옛 메모', updatedAt: 100, answered: true }, b: { memo: '새 사이트 새 메모', updatedAt: 400 }, c: { memo: '새 사이트 동일 시각', updatedAt: 200 }, d: { memo: '유지', updatedAt: 500 } }, studyHistory: { '2026-12-01': { reviewed: { b: { questionId: 'b', answeredAt: 400, correct: true }, c: { questionId: 'c', answeredAt: 200, correct: true }, d: { questionId: 'd', answeredAt: 500 } } } } };
      const sourceBackup = { bank: { backup: { id: 'backup', stem: '초기화 백업', documentId: 'backup-doc' } }, records: { backup: { memo: '보존할 백업', updatedAt: 100 } } };
      await seed(source, legacyOrigin, original, sourceBackup, [{ id: 'doc-a', name: 'original.pdf', text: '원본 PDF bytes' }, { id: 'backup-doc', name: 'backup.png', type: 'image/png', text: 'backup image bytes' }, { id: 'unrelated-private', name: 'private.pdf', text: 'do not export' }]);
      await source.evaluate(() => { localStorage.setItem('supabase-auth-token', 'SOURCE_PRIVATE_TOKEN'); localStorage.setItem('other-project', 'SOURCE_OTHER'); });
      await seed(target, staticOrigin, existing, { bank: { ownBackup: { id: 'ownBackup', stem: '기존 백업' } }, records: {} });
      await target.evaluate(() => localStorage.setItem('other-project', 'TARGET_OWN'));
      const before = await read(source), sourceFiles = await files(source);
      const popup = await popupFrom(source);
      await finished(source); await finished(popup);
      const result = await read(target), merged = JSON.parse(result.notebook), backup = JSON.parse(result.backup);
      assert.deepEqual(Object.keys(merged.bank).sort(), ['a', 'b', 'c', 'd']);
      assert.equal(merged.records.a.memo, '원본 새 메모');
      assert.equal(merged.records.a.answered, true, 'Nonconflicting fields survive');
      assert.equal(merged.records.b.memo, '새 사이트 새 메모');
      assert.equal(merged.records.b.answered, true);
      assert.equal(merged.records.c.memo, '새 사이트 동일 시각');
      assert.equal(merged.studyHistory['2026-12-01'].reviewed.a.correct, true);
      assert.equal(merged.studyHistory['2026-12-01'].reviewed.b.correct, true);
      assert.equal(merged.studyHistory['2026-12-01'].reviewed.c.correct, true, 'Equal history timestamps retain destination');
      assert.deepEqual(Object.keys(backup.bank).sort(), ['backup', 'ownBackup']);
      assert.equal(result.all['supabase-auth-token'], undefined);
      assert.equal(result.all['other-project'], 'TARGET_OWN');
      assert.deepEqual(await read(source), before);
      assert.deepEqual(await files(source), sourceFiles);
      const targetFiles = await files(target);
      assert.deepEqual(targetFiles.map(item => item.id).sort(), ['backup-doc', 'doc-a']);
      assert.equal(targetFiles.find(item => item.id === 'doc-a').text, '원본 PDF bytes');
      assert.equal(targetFiles.find(item => item.id === 'backup-doc').type, 'image/png');
      assert.equal(await popup.evaluate(() => location.hash), '#review');
      assert.match(await popup.locator('#content').textContent(), /공통 문제/);
      await source.locator('#study-migration-close').click();
      const second = await popupFrom(source);
      await finished(second);
      assert.deepEqual(JSON.parse((await read(target)).notebook), merged, 'Repeat transfer is idempotent');
    });

    await test('destination initiates pull, preserves existing blobs and recognizes missing originals', async context => {
      const source = await context.newPage(), target = await context.newPage();
      await seed(source, legacyOrigin, { bank: { a: { id: 'a', stem: '공부할 문제', documentId: 'same' }, missing: { id: 'missing', stem: '원본 없는 문제', documentId: 'missing-file' } }, records: { a: { memo: '메모', updatedAt: 10 } } }, null, [{ id: 'same', name: 'source.pdf', text: 'source' }]);
      await seed(target, staticOrigin, empty(), null, [{ id: 'same', name: 'target.pdf', text: 'target existing copy' }]);
      const before = await read(source);
      const popup = await popupFrom(target);
      await finished(target); await finished(popup);
      assert.match(await target.locator('#study-migration-status').textContent(), /원본 파일 1개/);
      assert.equal(JSON.parse((await read(target)).notebook).records.a.memo, '메모');
      assert.equal((await files(target))[0].text, 'target existing copy');
      assert.deepEqual(await read(source), before);
    });

    await test('ignores wrong origin, wrong sender window, wrong nonce and wrong protocol', async context => {
      const source = await context.newPage(), target = await context.newPage();
      await seed(source, legacyOrigin, { bank: { real: { id: 'real', stem: '진짜 기록' } }, records: {} });
      await seed(target, staticOrigin, empty());
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await context.route(`${legacyOrigin}/migration-fixture.js`, async route => { await gate; await route.continue(); });
      await target.evaluate(() => { const open = window.open; window.open = (...args) => (window.__peer = open.apply(window, args)); });
      const popupPromise = target.waitForEvent('popup');
      await target.locator('#study-migration-open').click();
      const popup = await popupPromise;
      await popup.waitForURL(/migration-send=/, { waitUntil: 'commit' });
      const nonce = new URL(popup.url()).hash.split('=')[1];
      await target.evaluate(({ origin, nonce }) => {
        const data = { protocol: 'jeongcheogi-notebook-transfer-v1', nonce, type: 'payload', payload: { version: 1, notebook: { bank: { attack: { stem: 'must not import' } }, records: {} }, backup: null, documents: [], missing: [] } };
        for (const change of [{ origin: 'https://untrusted.example' }, { source: window }, { data: { ...data, nonce: '0'.repeat(32) } }, { data: { ...data, protocol: 'other' } }]) window.dispatchEvent(new MessageEvent('message', { origin, source: window.__peer, data, ...change }));
      }, { origin: legacyOrigin, nonce });
      await target.waitForTimeout(200);
      assert.deepEqual(JSON.parse((await read(target)).notebook), empty());
      release();
      await finished(target);
      assert.deepEqual(Object.keys(JSON.parse((await read(target)).notebook).bank), ['real']);
    });

    await test('popup blocking offers working retry', async context => {
      const page = await context.newPage();
      await seed(page, staticOrigin, empty());
      await page.evaluate(() => { window.__normalOpen = window.open; window.open = () => null; });
      await page.locator('#study-migration-open').click();
      await failed(page, '팝업이 차단');
      await page.evaluate(() => { window.open = window.__normalOpen; });
      const popup = await popupFrom(page, '#study-migration-retry');
      await finished(page); await finished(popup);
      assert.deepEqual(JSON.parse((await read(page)).notebook), empty());
    });

    await test('closed popup stops waiting and offers retry', async context => {
      const page = await context.newPage();
      await seed(page, staticOrigin, empty());
      await context.route(`${legacyOrigin}/migration-fixture.js`, route => route.abort());
      const popup = await popupFrom(page);
      await popup.close();
      await failed(page, '창이 닫혔어요');
      assert.deepEqual(JSON.parse((await read(page)).notebook), empty());
    });

    await test('corrupt destination is retained byte for byte', async context => {
      const source = await context.newPage(), target = await context.newPage();
      await seed(source, legacyOrigin, { bank: { a: { id: 'a', stem: '새 문제' } }, records: {} });
      await seed(target, staticOrigin, '{broken-json');
      const before = await read(source);
      await popupFrom(target);
      await failed(target, '손상');
      assert.equal((await read(target)).notebook, '{broken-json');
      assert.deepEqual(await read(source), before);
    });

    await test('failed backup commit rolls notebook back and retry succeeds', async context => {
      const source = await context.newPage(), target = await context.newPage();
      await seed(source, legacyOrigin, { bank: { a: { id: 'a', stem: '추가 문제' } }, records: {} }, { bank: { b: { id: 'b', stem: '백업 문제' } }, records: {} });
      await seed(target, staticOrigin, { bank: { existing: { id: 'existing', stem: '기존 문제' } }, records: {} });
      const before = await read(target);
      await target.evaluate(backupKey => {
        window.__failBackup = true;
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) { if (key === backupKey && window.__failBackup) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, key, value); };
      }, backupKey);
      await popupFrom(target);
      await failed(target, '저장 공간');
      assert.deepEqual(await read(target), before);
      await target.evaluate(() => { window.__failBackup = false; });
      await popupFrom(target, '#study-migration-retry');
      await finished(target);
      assert.deepEqual(Object.keys(JSON.parse((await read(target)).notebook).bank).sort(), ['a', 'existing']);
      assert.ok(JSON.parse((await read(target)).backup).bank.b);
    });

    await test('unavailable destination file storage does not lose existing notebook', async context => {
      const source = await context.newPage(), target = await context.newPage();
      await seed(source, legacyOrigin, { bank: { a: { id: 'a', stem: '파일 문제', documentId: 'doc' } }, records: {} }, null, [{ id: 'doc', name: 'doc.pdf', text: 'source doc' }]);
      await seed(target, staticOrigin, empty());
      const before = await read(target);
      await target.evaluate(() => { indexedDB.open = () => { throw new DOMException('denied', 'SecurityError'); }; });
      await popupFrom(target);
      await failed(target, '원본 파일 저장소');
      assert.deepEqual(await read(target), before);
    });

    await test('unresponsive popup has a finite timeout', async context => {
      const page = await context.newPage();
      await seed(page, staticOrigin, empty());
      await context.route(`${legacyOrigin}/migration-fixture.js`, route => route.abort());
      await page.clock.install();
      await popupFrom(page);
      await page.clock.fastForward(181000);
      await failed(page, '연결 시간이');
      assert.deepEqual(JSON.parse((await read(page)).notebook), empty());
    });
    console.log(JSON.stringify({ originIsolation: true, bundleSources, tests: results }, null, 2));
  } finally {
    await browser.close();
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  }
})().catch(error => { console.error(error); process.exitCode = 1; for (const server of servers) server.close(); });
