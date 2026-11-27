function safeQuestionImage(value) {
  if (typeof value !== "string" || value.length > 2000) return "";
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port || url.hash) return "";
    const allowed = url.origin === "https://img.comcbt.com" && url.pathname.startsWith("/cbt/data/")
      || url.origin === "https://img.gichulkok.com" && url.pathname.startsWith("/img/jeongbo-cheori-gisa/");
    return allowed ? url.href : "";
  } catch { return ""; }
}
