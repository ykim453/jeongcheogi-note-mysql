const NOTEBOOK_SITES = Object.freeze({
  "https://jeongcheogi-note.onrender.com": "정처기 오답노트 (웹 배포 서버)",
  "http://localhost:8080": "정처기 오답노트 (로컬 서버)"
});
const DEFAULT_NOTEBOOK = "https://jeongcheogi-note.onrender.com";
function notebookSettings(value = {}) {
  return {enabled:value.enabled !== false, destination:Object.hasOwn(NOTEBOOK_SITES,value.destination) ? value.destination : DEFAULT_NOTEBOOK};
}
