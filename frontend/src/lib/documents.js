import { getCsrfToken } from "./api.js";

export const GUEST_STORAGE_KEY = "jeongcheogi-note-v1";

function openDocumentDb() {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("jeongcheogi-documents", 1);
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains("files")) {
        opening.result.createObjectStore("files");
      }
    };
    opening.onerror = () => reject(new Error("원본을 브라우저에 저장하지 못했어요. 저장 공간을 확인해 주세요."));
    opening.onsuccess = () => resolve(opening.result);
  });
}

export async function localDocument(id, value, ownerKey = GUEST_STORAGE_KEY) {
  const key = ownerKey === GUEST_STORAGE_KEY ? id : `${ownerKey}:${id}`;
  const db = await openDocumentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", value ? "readwrite" : "readonly");
    const store = tx.objectStore("files");
    const op = value ? store.put(value, key) : store.get(key);
    tx.oncomplete = () => {
      db.close();
      resolve(op.result);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(new Error("원본을 브라우저에서 불러오거나 저장하지 못했어요."));
    };
  });
}

export async function uploadServerDocument(id, fileRecord) {
  const form = new FormData();
  form.append("file", fileRecord.blob, fileRecord.name || "attachment");
  form.append("id", id);
  const csrfToken = getCsrfToken();
  const response = await fetch("/api/documents", {
    method: "POST",
    credentials: "same-origin",
    headers: csrfToken ? { "X-CSRFToken": csrfToken } : {},
    body: form,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "원본을 계정에 저장하지 못했어요. 연결을 확인해 주세요.");
  }
  return response.json();
}

export async function downloadServerDocument(id, fallbackName = "첨부 원본") {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("계정에서 원본을 불러오지 못했어요. 연결을 확인해 주세요.");
  }
  const blob = await response.blob();
  const rawHeader = response.headers.get("X-Document-Name");
  let name = fallbackName;
  if (rawHeader) {
    try {
      name = decodeURIComponent(rawHeader);
    } catch {
      name = rawHeader;
    }
  }
  return { blob, name };
}

export async function storedDocument(id, value, { ownerKey, isLoggedIn, fallbackName }) {
  let file = await localDocument(id, value, ownerKey);
  if (value && isLoggedIn) {
    try {
      await uploadServerDocument(id, value);
    } catch {
      // IndexedDB copy is preserved even if remote document sync is unavailable
    }
  }
  if (!value && !file && isLoggedIn) {
    file = await downloadServerDocument(id, fallbackName);
    if (file) await localDocument(id, file, ownerKey);
  }
  return file;
}
