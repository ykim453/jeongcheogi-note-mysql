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

async function readCbtCatalogQuestion(examRef, number, signal) {
  try {
    const timeout = AbortSignal.timeout(isStaticStudySite ? 90000 : 6500);
    const response = await fetch(`/api/catalog/cbt/${examRef}/${number}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (response.status === 404) return { question: null };
    if (!response.ok) return { unavailable: true };
    const { stem, options, answer, sourceTitle, sourceUrl, licenseUrl } = await response.json();
    if (typeof stem !== "string" || !stem.trim() || !Array.isArray(options) || options.length !== 4 ||
        options.some(option => typeof option !== "string" || !option.trim()) || ![1, 2, 3, 4].includes(answer)) {
      return { unavailable: true };
    }
    return { question: { stem, options, answer, catalogCredit: { title: sourceTitle, sourceUrl, licenseUrl } } };
  } catch {
    return { unavailable: true };
  }
}

function catalogCreditMarkup(credit) {
  if (!credit?.title) return "";
  const external = value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !url.port ? escape(url.href) : "";
    } catch { return ""; }
  };
  const source = external(credit.sourceUrl);
  const license = external(credit.licenseUrl);
  if (!source || !license) return "";
  return `<p class="source-note">출처 <a href="${source}" target="_blank" rel="noopener">${escape(credit.title)}</a> · <a href="${license}" target="_blank" rel="noopener">이용 조건</a></p>`;
}
