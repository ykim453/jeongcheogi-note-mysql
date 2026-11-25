const NOTEBOOK_SITES = Object.freeze({
  "https://jeongcheogi-note.onrender.com": "Supabase · 로그인 버전",
  "https://jeongcheogi-note-mysql.onrender.com": "C# · 로그인 없는 버전",
  "https://jeongcheogi-note-vfmrw3.buzzytune8193.chatgpt.site": "기존 ChatGPT 공유 사이트"
});
const DEFAULT_NOTEBOOK = "https://jeongcheogi-note-mysql.onrender.com";
function notebookSettings(value = {}) {
  return {enabled:value.enabled !== false, destination:Object.hasOwn(NOTEBOOK_SITES,value.destination) ? value.destination : DEFAULT_NOTEBOOK};
}
