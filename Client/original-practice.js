const originalQuestionCache = new Map();
const practiceRoundCache = new Map();
const practiceLoads = new Map();
const practiceCacheName = "jeongcheogi-practice-v1";
let practiceRequest = 0;
let practicePrefetchTimer;
let practiceLoading = null;

function renderPracticeLoading() {
  const slow = Date.now() - practiceLoading.startedAt >= 5000;
  content.innerHTML = `<section class="card empty" role="status"><h2>문제를 불러오고 있어요</h2>
    <p class="dim" id="practice-load-message">${slow ? "서버 응답을 기다리고 있어요. 처음 연결할 때는 1분 정도 걸릴 수 있어요." : "잠시만 기다려 주세요."}</p>
    <button type="button" class="btn" data-go="library">목록으로</button></section>`;
}

function validPracticeRows(rows, roundId) {
  return Array.isArray(rows) && rows.length === practiceCounts[`original-${roundId}`] && rows.length > 0 &&
    new Set(rows.map(q => q?.id)).size === rows.length &&
    new Set(rows.map(q => q?.number)).size === rows.length &&
    rows.every(q => q && typeof q.id === "string" && q.id.startsWith(`original:${roundId}:`) &&
      q.exam === `original-${roundId}` && Number.isInteger(q.number) && q.number >= 1 && q.number <= 100 &&
      q.subject === Math.floor((q.number-1)/20) && typeof q.stem === "string" && q.stem.trim() &&
      typeof q.title === "string" && typeof q.topic === "string" &&
      typeof q.explanation === "string" && Array.isArray(q.options) && q.options.length === 4 &&
      q.options.every(option => typeof option === "string" && option.trim()) &&
      new Set(q.options).size === 4 && [1,2,3,4].includes(q.answer));
}

async function readPracticeCache(url, roundId) {
  try {
    const cache = await caches.open(practiceCacheName);
    const response = await cache.match(url);
    if (!response) return null;
    const rows = await response.json();
    if (response.ok && validPracticeRows(rows, roundId)) return rows;
    await cache.delete(url);
  } catch { /* Storage can be unavailable; the network remains usable. */ }
  return null;
}

async function writePracticeCache(url, rows) {
  try {
    const cache = await caches.open(practiceCacheName);
    await cache.put(url, new Response(JSON.stringify(rows), {headers:{"Content-Type":"application/json"}}));
    // Bound public question data separately from personal records. Keep two complete versions at most.
    const entries = await cache.keys();
    await Promise.all(entries.slice(0, Math.max(0, entries.length - exams.length * 2)).map(entry => cache.delete(entry)));
  } catch { /* Full or disabled storage must not prevent practice. */ }
}

function loadPracticeRound(roundId) {
  if (practiceRoundCache.has(roundId)) return Promise.resolve(practiceRoundCache.get(roundId));
  if (practiceLoads.has(roundId)) return practiceLoads.get(roundId);
  const pending = (async () => {
    const url = `/api/practice/${encodeURIComponent(roundId)}?v=${encodeURIComponent(practiceVersion)}`;
    let rows = await readPracticeCache(url, roundId);
    if (!rows) {
      const response = await fetch(url, {signal:AbortSignal.timeout(90000)});
      if (!response.ok) throw new Error("practice_unavailable");
      rows = await response.json();
      if (!validPracticeRows(rows, roundId)) throw new Error("invalid_practice");
      void writePracticeCache(url, rows);
    }
    practiceRoundCache.set(roundId, rows);
    rows.forEach(q => originalQuestionCache.set(q.id, q));
    return rows;
  })();
  practiceLoads.set(roundId, pending);
  pending.then(() => practiceLoads.delete(roundId), () => practiceLoads.delete(roundId));
  return pending;
}

function canPrefetchPractice() {
  const connection = navigator.connection;
  return document.visibilityState === "visible" && !connection?.saveData && !/^(slow-)?2g$/.test(connection?.effectiveType || "");
}

function schedulePracticePrefetch() {
  clearTimeout(practicePrefetchTimer);
  if (!canPrefetchPractice()) return;
  practicePrefetchTimer = setTimeout(() => {
    if (!canPrefetchPractice() || !document.getElementById("practice-library-title")) return;
    const button = content.querySelector("#exam-catalog [data-original-round]");
    if (button) loadPracticeRound(button.dataset.originalRound).catch(() => {});
  }, 600);
}

async function startOriginalRound(roundId, subject = "all", updateHistory = true) {
  const round = exams.find(item => item.id === roundId);
  if (!round || !["all", "0", "1", "2", "3", "4"].includes(subject)) { navigate("library"); return; }
  const request = ++practiceRequest;
  view = "practice";
  roundReviewExam = null;
  session = null;
  const hash = `#practice/${roundId}/${subject}`;
  if (updateHistory && location.hash !== hash) history.pushState(null, "", hash);
  practiceLoading = {request, startedAt:Date.now()};
  if (!practiceRoundCache.has(roundId)) render();
  const slowLoadTimer = setTimeout(() => {
    if (request === practiceRequest && $("practice-load-message"))
      $("practice-load-message").textContent = "서버 응답을 기다리고 있어요. 처음 연결할 때는 1분 정도 걸릴 수 있어요.";
  }, 5000);
  try {
    const rows = await loadPracticeRound(roundId);
    if (request !== practiceRequest) return;
    practiceLoading = null;
    refreshStoredData();
    const questions = rows.filter(q => subject === "all" || q.subject === Number(subject));
    session = {ids:questions.map(q => q.id), label:`${round.title} 대비 · 자체 제작`, review:false,
      originalRound:roundId, index:0, selected:null, result:null, correct:0, completed:false};
    render();
    $("question-heading")?.focus();
  } catch {
    if (request !== practiceRequest) return;
    practiceLoading = null;
    content.innerHTML = `<section class="card empty" role="alert"><h2>문제를 불러오지 못했어요</h2>
      <p class="dim">연결을 확인한 뒤 다시 시도해 주세요.</p>
      <button type="button" class="btn primary" data-original-round="${escape(roundId)}" data-practice-subject="${subject}">다시 시도</button>
      <button type="button" class="btn" data-go="library">목록으로</button></section>`;
  } finally {
    clearTimeout(slowLoadTimer);
  }
}

function renderOriginalLibrary() {
  const rounds = exams.filter(exam => yearFilter === "all" || exam.year === Number(yearFilter));
  const saved = Object.values(data.bank).filter(q => !q.id.startsWith("original:") && isGraded(q) && !recordFor(q.id).removedAt);
  const total = Object.values(practiceCounts).reduce((sum, count) => sum + count, 0);
  const cards = rounds.map(exam => {
    const key = `original-${exam.id}`;
    const count = practiceCounts[key] || 0;
    const answered = Object.values(data.bank).filter(q => q.exam === key && recordFor(q.id).answered && !recordFor(q.id).removedAt).length;
    const review = Object.values(data.bank).filter(q => q.exam === key && !recordFor(q.id).removedAt && ["pending", "done"].includes(recordFor(q.id).review)).length;
    return `<article class="card exam-card${answered ? " has-answered" : ""}" data-exam-round="${exam.kokRound}">
      <div class="row between"><h3>${escape(exam.title)} 대비</h3><span class="kicker">자체 제작</span></div>
      <p class="dim small">${count}문제 · 5과목 · 정답과 해설</p><p class="small dim">풀이 ${answered} / ${count}</p>
      <div class="row"><button type="button" class="btn primary" data-original-round="${escape(exam.id)}" ${count ? "" : "disabled"}>문제 풀기</button>
      ${review ? `<button type="button" class="btn" data-original-review="${escape(exam.id)}">오답 복습 · ${review}</button>` : ""}</div>
      <details class="practice-subject-picker"><summary class="small">과목별 풀기</summary><div class="practice-subject-links">${subjects.map((name,i) =>
        `<button type="button" class="btn" data-original-round="${escape(exam.id)}" data-practice-subject="${i}">${escape(name)} <span class="small">20</span></button>`).join("")}</div></details>
    </article>`;
  }).join("");
  content.innerHTML = `<section aria-labelledby="practice-library-title">
    <div class="row between subhead"><div><h2 id="practice-library-title">2020~2026년 회차별 자체 제작 모의고사</h2>
      <p class="dim small">전체 ${exams.length}회차 · ${total.toLocaleString()}문제 · 회차당 100문제</p></div>
      <button type="button" class="btn" id="open-import">문제 파일 가져오기</button></div>
    <p class="dim small strip">연도·회차는 학습용 분류예요. 실제 해당 회차의 기출·복원문제가 아닌 자체 제작 문제이며, 같은 개념도 회차별 조건과 데이터를 바꿔 연습합니다.</p>
    <div class="row filters" aria-label="모의고사 연도">${[["all","전체"],...[2026,2025,2024,2023,2022,2021,2020].map(year=>[String(year),year+'년'])].map(([id,label])=>
      `<button type="button" class="btn" data-year="${id}" aria-pressed="${yearFilter===id}">${label}</button>`).join("")}</div>
    <p class="small dim strip" role="status">${rounds.length}개 회차</p><div class="library" id="exam-catalog">${cards}</div>
    <div class="row actions">${saved.length ? `<button type="button" class="btn" data-saved-practice>가져온 문제 풀기 · ${saved.length}</button>` : ""}<button type="button" class="btn" data-go="review">오답노트 보기</button></div>
    <details class="original-source-links"><summary>실제 기출 원문 사이트</summary>
      <p class="dim small question-area">실제 기출문제는 아래 외부 사이트에서 확인할 수 있어요. 이 앱의 자체 제작 문제와는 별도 자료입니다.</p>
      <div class="collection question-area">${rounds.map(exam => `<div class="row between"><span>${escape(exam.title)}</span><div class="row">
        <a class="btn" href="${exam.url}" target="_blank" rel="noopener">기출콕</a>${exam.cbtUrl ? `<a class="btn" href="${exam.cbtUrl}" target="_blank" rel="noopener">CBT</a>` : ""}</div></div>`).join("")}</div>
      <button type="button" class="btn question-area" id="open-cbt-paste">CBT 문제 추가</button></details>
    </section>`;
  schedulePracticePrefetch();
}

function prefetchPracticeIntent(event) {
  const button = event.target.closest("[data-original-round]");
  if (!button || !canPrefetchPractice() || button.contains(event.relatedTarget)) return;
  loadPracticeRound(button.dataset.originalRound).catch(() => {});
}
document.addEventListener("pointerover", prefetchPracticeIntent);
document.addEventListener("focusin", prefetchPracticeIntent);

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.originalRound) startOriginalRound(button.dataset.originalRound, button.dataset.practiceSubject || "all");
  if (button.dataset.year !== undefined) {
    yearFilter = button.dataset.year;
    render();
    content.querySelector(`[data-year="${yearFilter}"]`)?.focus({preventScroll:true});
  }
  if (button.dataset.originalReview) {
    refreshStoredData();
    const key = `original-${button.dataset.originalReview}`;
    const ids = Object.values(data.bank).filter(q => q.exam === key && !recordFor(q.id).removedAt &&
      ["pending", "done"].includes(recordFor(q.id).review)).sort((a,b) => a.number-b.number).map(q => q.id);
    if (!ids.length) { render(); return; }
    ++practiceRequest;
    view = "review";
    history.pushState(null, "", "#review");
    startSession(ids, "자체 제작 문제 복습", true);
  }
  if (button.hasAttribute("data-saved-practice")) {
    ++practiceRequest;
    const ids = Object.values(data.bank).filter(q => !q.id.startsWith("original:") && isGraded(q) && !recordFor(q.id).removedAt).map(q => q.id);
    view = "practice";
    startSession(ids, "가져온 문제");
  }
});
