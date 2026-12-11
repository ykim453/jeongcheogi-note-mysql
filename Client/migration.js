// Explicit, origin-bound transfer of this notebook only. The source is never deleted.
(() => {
  const legacyOrigin = new URL(studyLegacyOrigin).origin;
  const staticOrigin = new URL(studyStaticSiteOrigin).origin;
  const isLegacy = location.origin === legacyOrigin;
  const isDestination = location.origin === staticOrigin;
  if (!isLegacy && !isDestination) return;
  const notebookKey = "jeongcheogi-note-v1";
  const backupKey = `${notebookKey}:reset-backup`;
  const protocol = "jeongcheogi-notebook-transfer-v1";
  const timeoutMs = 180000;
  let active = null;

  const button = document.createElement("button");
  button.id = "study-migration-open";
  button.type = "button";
  button.className = "btn ghost";
  button.textContent = isLegacy ? "빠른 사이트로 기록 옮기기" : "이전 주소 기록 가져오기";
  document.querySelector(".page-footer .row")?.prepend(button);

  const dialog = document.createElement("dialog");
  dialog.id = "study-migration-dialog";
  dialog.setAttribute("aria-labelledby", "study-migration-title");
  dialog.innerHTML = `<div class="row between"><h2 id="study-migration-title">학습 기록 옮기기</h2><button type="button" class="btn ghost" id="study-migration-close">닫기</button></div><p class="dim question-area">저장한 문제·메모·복습 기록과 원본 파일을 합쳐요. 이전 주소의 기록도 그대로 남아요.</p><p id="study-migration-status" class="status" role="status" aria-live="polite"></p><div class="row question-area"><button type="button" class="btn primary" id="study-migration-retry" hidden>다시 시도</button><a class="btn" id="study-migration-visit" hidden>빠른 사이트 열기</a></div>`;
  document.body.append(dialog);
  const status = dialog.querySelector("#study-migration-status");
  const retry = dialog.querySelector("#study-migration-retry");
  const visit = dialog.querySelector("#study-migration-visit");
  visit.href = `${staticOrigin}/#review`;
  visit.target = "_blank";
  visit.rel = "noopener";

  function say(message, error = false) {
    status.textContent = message;
    status.classList.toggle("error", error);
  }
  function show() {
    retry.hidden = true;
    visit.hidden = true;
    if (!dialog.open) dialog.showModal();
  }
  function send(operation, type, extra = {}) {
    operation.peer.postMessage({ protocol, nonce: operation.nonce, type, ...extra }, operation.origin);
  }
  function finish(operation, message, failed = false) {
    if (active !== operation) return;
    clearInterval(operation.timer);
    active = null;
    button.disabled = false;
    retry.hidden = !failed;
    visit.hidden = failed || !isLegacy;
    say(message, failed);
  }
  function fail(operation, message) {
    if (active !== operation) return;
    try { send(operation, "failed", { message }); } catch { /* The other window may be closed. */ }
    finish(operation, message, true);
  }
  function cancel() {
    if (active) fail(active, "기록 옮기기를 중단했어요. 다시 시도할 수 있어요.");
  }
  dialog.querySelector("#study-migration-close").addEventListener("click", () => { cancel(); dialog.close(); });
  dialog.addEventListener("cancel", cancel);
  dialog.addEventListener("close", cancel);

  function track(peer, origin, nonce, role) {
    const operation = { peer, origin, nonce, role, started: Date.now(), busy: false };
    active = operation;
    button.disabled = true;
    operation.timer = setInterval(() => {
      if (active !== operation) return;
      if (peer.closed) fail(operation, "기록을 옮기는 창이 닫혔어요. 다시 시도해 주세요.");
      else if (Date.now() - operation.started > timeoutMs) fail(operation, "연결 시간이 오래 걸려 중단했어요. 이전 사이트가 열린 뒤 다시 시도해 주세요.");
    }, 500);
    return operation;
  }
  function start() {
    cancel();
    show();
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, "0")).join("");
    const origin = isLegacy ? staticOrigin : legacyOrigin;
    const mode = isLegacy ? "receive" : "send";
    const peer = window.open(`${origin}/#migration-${mode}=${nonce}`, `study-migration-${nonce}`, "popup,width=1100,height=850");
    if (!peer) {
      say("팝업이 차단됐어요. 이 사이트의 팝업을 허용한 뒤 다시 시도해 주세요.", true);
      retry.hidden = false;
      return;
    }
    track(peer, origin, nonce, isLegacy ? "sender" : "receiver");
    say("이전 주소와 연결하고 있어요. 처음 열 때는 잠시 걸릴 수 있어요.");
  }
  button.addEventListener("click", start);
  retry.addEventListener("click", start);

  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const forbidden = new Set(["__proto__", "prototype", "constructor"]);
  function validateTree(value, depth = 0) {
    if (depth > 30) throw new Error("저장된 기록의 구조를 확인하지 못했어요.");
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (forbidden.has(key)) throw new Error("저장된 기록의 구조를 확인하지 못했어요.");
        validateTree(child, depth + 1);
      }
    }
  }
  function notebook(value) {
    if (value === null) return null;
    if (!object(value) || !object(value.bank) || !object(value.records)) throw new Error("저장된 기록을 읽지 못했어요. 원래 기록은 그대로 남아 있어요.");
    validateTree(value);
    for (const entry of [...Object.values(value.bank), ...Object.values(value.records)]) {
      if (!object(entry)) throw new Error("저장된 문제 또는 메모의 형식이 맞지 않아요.");
    }
    if (value.studyHistory !== undefined) {
      if (!object(value.studyHistory)) throw new Error("복습 기록의 형식이 맞지 않아요.");
      for (const kinds of Object.values(value.studyHistory)) {
        if (!object(kinds)) throw new Error("복습 기록의 형식이 맞지 않아요.");
        for (const entries of Object.values(kinds)) {
          if (!object(entries) || Object.values(entries).some(entry => !object(entry))) throw new Error("복습 기록의 형식이 맞지 않아요.");
        }
      }
    }
    return value;
  }
  function readNotebook(key) {
    try { return notebook(JSON.parse(localStorage.getItem(key) || "null")); }
    catch (error) {
      if (error instanceof SyntaxError) throw new Error("저장된 기록이 손상되어 읽지 못했어요. 기존 기록은 바꾸지 않았어요.");
      throw error;
    }
  }
  const stamp = (entry, fallback = 0) => Math.max(Number(entry?.updatedAt) || 0, Number(entry?.removedAt) || 0, fallback);
  function mergeEntry(existing, incoming, oldTime = stamp(existing), newTime = stamp(incoming)) {
    if (!existing) return { ...incoming };
    if (!incoming) return { ...existing };
    return newTime > oldTime ? { ...existing, ...incoming } : { ...incoming, ...existing };
  }
  function mergeNotebook(existing, incoming) {
    if (!incoming) return existing;
    if (!existing) return incoming;
    const merged = { ...incoming, ...existing, bank: { ...existing.bank }, records: { ...existing.records }, studyHistory: {} };
    for (const [id, entry] of Object.entries(incoming.bank)) {
      merged.bank[id] = mergeEntry(existing.bank[id], entry, stamp(existing.bank[id], stamp(existing.records[id])), stamp(entry, stamp(incoming.records[id])));
    }
    for (const [id, entry] of Object.entries(incoming.records)) merged.records[id] = mergeEntry(existing.records[id], entry);
    for (const history of [existing.studyHistory || {}, incoming.studyHistory || {}]) {
      for (const [day, kinds] of Object.entries(history)) {
        const targetDay = merged.studyHistory[day] ||= {};
        for (const [kind, entries] of Object.entries(kinds)) {
          const target = targetDay[kind] ||= {};
          for (const [id, entry] of Object.entries(entries)) target[id] = mergeEntry(target[id], entry, Number(target[id]?.answeredAt) || 0, Number(entry.answeredAt) || 0);
        }
      }
    }
    return merged;
  }
  function documentIds(...notebooks) {
    return new Set(notebooks.flatMap(value => Object.values(value?.bank || {}).map(question => question.documentId).filter(id => typeof id === "string" && id)));
  }
  function openDocuments() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { settled = true; reject(new Error("원본 파일 저장소를 여는 데 오래 걸려요. 다시 시도해 주세요.")); }, 12000);
      let request;
      try { request = indexedDB.open("jeongcheogi-documents", 1); }
      catch { clearTimeout(timer); reject(new Error("원본 파일 저장소를 열 수 없어요. 브라우저의 저장 허용 설정을 확인해 주세요.")); return; }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("files")) request.result.createObjectStore("files");
      };
      request.onerror = request.onblocked = () => { settled = true; clearTimeout(timer); reject(new Error("원본 파일 저장소를 열 수 없어요. 다른 창을 닫고 다시 시도해 주세요.")); };
      request.onsuccess = () => {
        clearTimeout(timer);
        if (settled) { request.result.close(); return; }
        resolve(request.result);
      };
    });
  }
  async function readDocuments(ids) {
    if (!ids.size) return { documents: [], missing: [] };
    const db = await openDocuments();
    try {
      return await new Promise((resolve, reject) => {
        const documents = [], missing = [];
        const tx = db.transaction("files", "readonly");
        const timer = setTimeout(() => { tx.abort(); }, 20000);
        tx.onerror = tx.onabort = () => { clearTimeout(timer); reject(new Error("원본 파일을 읽지 못했어요. 다시 시도해 주세요.")); };
        tx.oncomplete = () => { clearTimeout(timer); resolve({ documents, missing }); };
        for (const key of ids) {
          const request = tx.objectStore("files").get(key);
          request.onsuccess = () => {
            const value = request.result;
            if (value?.blob instanceof Blob) documents.push({ key, value: { blob: value.blob, name: String(value.name || "원본 파일") } });
            else missing.push(key);
          };
        }
      });
    } finally { db.close(); }
  }
  async function saveDocuments(documents, operation) {
    if (!documents.length) return;
    const db = await openDocuments();
    try {
      if (active !== operation) throw new Error("기록 옮기기를 중단했어요.");
      await new Promise((resolve, reject) => {
        const tx = db.transaction("files", "readwrite");
        const store = tx.objectStore("files");
        const timer = setTimeout(() => { tx.abort(); }, 20000);
        tx.onerror = tx.onabort = () => { clearTimeout(timer); reject(new Error("원본 파일을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.")); };
        tx.oncomplete = () => { clearTimeout(timer); resolve(); };
        for (const item of documents) {
          const request = store.get(item.key);
          request.onsuccess = () => {
            // Identical document IDs name the same source; retain any existing valid copy.
            if (!(request.result?.blob instanceof Blob)) store.put(item.value, item.key);
          };
        }
      });
    } finally { db.close(); }
  }
  async function exportNotebook(operation) {
    if (operation.busy) return;
    operation.busy = true;
    say("저장한 기록과 원본 파일을 확인하고 있어요.");
    try {
      const current = readNotebook(notebookKey), backup = readNotebook(backupKey);
      const files = await readDocuments(documentIds(current, backup));
      if (active !== operation) return;
      send(operation, "payload", { payload: { version: 1, notebook: current, backup, ...files } });
      say("새 사이트에 기록을 저장하고 있어요. 완료될 때까지 두 창을 열어 두세요.");
    } catch (error) { fail(operation, error.message || "기록을 읽지 못했어요. 다시 시도해 주세요."); }
  }
  async function importNotebook(operation, payload) {
    if (operation.busy) return;
    operation.busy = true;
    say("기존 기록과 합쳐 저장하고 있어요.");
    try {
      if (!object(payload) || payload.version !== 1 || !Array.isArray(payload.documents) || !Array.isArray(payload.missing)) throw new Error("전달된 기록의 형식이 맞지 않아요.");
      const incoming = notebook(payload.notebook), backup = notebook(payload.backup);
      const references = documentIds(incoming, backup);
      const seen = new Set();
      for (const item of payload.documents) {
        if (!object(item) || !references.has(item.key) || seen.has(item.key) || !object(item.value) || !(item.value.blob instanceof Blob) || typeof item.value.name !== "string") throw new Error("전달된 원본 파일의 형식이 맞지 않아요.");
        seen.add(item.key);
      }
      if (payload.missing.some(key => !references.has(key))) throw new Error("전달된 원본 파일 목록이 맞지 않아요.");
      // Read before writing files as well: a corrupt destination must never be overwritten.
      readNotebook(notebookKey); readNotebook(backupKey);
      await saveDocuments(payload.documents, operation);
      if (active !== operation) return;
      // Reread after asynchronous file writes to include edits from other tabs.
      const prior = localStorage.getItem(notebookKey), priorBackup = localStorage.getItem(backupKey);
      const merged = mergeNotebook(readNotebook(notebookKey), incoming);
      const mergedBackup = mergeNotebook(readNotebook(backupKey), backup);
      try {
        if (merged) localStorage.setItem(notebookKey, JSON.stringify(merged));
        if (mergedBackup) localStorage.setItem(backupKey, JSON.stringify(mergedBackup));
      } catch {
        // Roll back only keys changed by this synchronous commit; neither source is removed.
        try {
          if (prior === null) localStorage.removeItem(notebookKey); else localStorage.setItem(notebookKey, prior);
          if (priorBackup === null) localStorage.removeItem(backupKey); else localStorage.setItem(backupKey, priorBackup);
        } catch { /* Existing copies at the source remain available for retry. */ }
        throw new Error("기록을 저장하지 못했어요. 브라우저 저장 공간을 확인한 뒤 다시 시도해 주세요. 이전 주소의 기록은 그대로 있어요.");
      }
      refreshStoredData();
      navigate("review");
      window.dispatchEvent(new Event("notebook-changed"));
      const missingCount = [...references].filter(key => !seen.has(key)).length;
      const hasRecords = Boolean(incoming && (Object.keys(incoming.bank).length || Object.keys(incoming.records).length || Object.keys(incoming.studyHistory || {}).length)) || Boolean(backup);
      const message = !hasRecords ? "이전 주소에 옮길 기록이 없어요. 새 사이트의 기록은 그대로 유지했어요." : missingCount ? `기록을 옮겼어요. 이전 주소에 이미 없던 원본 파일 ${missingCount}개는 옮길 수 없었어요. 문제와 메모는 보존했어요.` : "문제·메모·복습 기록과 원본 파일을 옮겼어요. 이전 주소의 기록도 그대로 남아 있어요.";
      send(operation, "complete", { message });
      finish(operation, message);
    } catch (error) { fail(operation, error.message || "기록을 저장하지 못했어요. 다시 시도해 주세요."); }
  }
  window.addEventListener("message", event => {
    const operation = active;
    if (!operation || event.origin !== operation.origin || event.source !== operation.peer) return;
    const message = event.data;
    if (!object(message) || message.protocol !== protocol || message.nonce !== operation.nonce) return;
    if (message.type === "ready") {
      if (operation.role === "sender") void exportNotebook(operation);
      else send(operation, "request");
    } else if (message.type === "request" && operation.role === "sender") void exportNotebook(operation);
    else if (message.type === "payload" && operation.role === "receiver") void importNotebook(operation, message.payload);
    else if (message.type === "complete" && operation.role === "sender") finish(operation, String(message.message || "기록을 옮겼어요."));
    else if (message.type === "failed") finish(operation, String(message.message || "기록을 옮기지 못했어요. 다시 시도해 주세요."), true);
  });

  const invitation = /^#migration-(send|receive)=([a-f0-9]{32})$/.exec(location.hash);
  if (invitation && window.opener && ((isLegacy && invitation[1] === "send") || (isDestination && invitation[1] === "receive"))) {
    show();
    const operation = track(window.opener, isLegacy ? staticOrigin : legacyOrigin, invitation[2], isLegacy ? "sender" : "receiver");
    history.replaceState(null, "", `${location.pathname}${location.search}#review`);
    say("기록을 옮기는 창과 연결하고 있어요.");
    send(operation, "ready");
  }
})();
