// Called only by the user's explicit private-artifact deletion control.
export async function purgeBrowserArtifacts({storage = localStorage, documents = indexedDB, cacheStore = globalThis.caches} = {}) {
  const backupKey = 'jeongcheogi-note-v1:reset-backup';
  const hadBackup = storage.getItem(backupKey) !== null;
  await new Promise((resolve, reject) => {
    const request = documents.deleteDatabase('jeongcheogi-documents');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(new Error('첨부 원본을 삭제하지 못했어요. 다시 시도해 주세요.'));
    request.onblocked = () => reject(new Error('다른 오답노트 탭을 닫은 뒤 다시 시도해 주세요.'));
  });
  const removedCache = cacheStore ? await cacheStore.delete('jeongcheogi-practice-v1') : false;
  storage.removeItem(backupKey);
  if (storage.getItem(backupKey) !== null) throw new Error('복원 백업을 삭제하지 못했어요.');
  return {backupRemoved: hadBackup, documentsDeleted: true, practiceCacheRemoved: removedCache};
}
