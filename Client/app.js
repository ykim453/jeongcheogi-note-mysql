"use strict";

const subjects = ["소프트웨어 설계", "소프트웨어 개발", "데이터베이스 구축", "프로그래밍 언어 활용", "정보시스템 구축 관리"];
const examples = [
  [0, "한 클래스에 서로 관련 없는 책임이 모여 있다. 변경의 영향을 줄이려면 어떤 방향으로 설계하는 것이 적절한가?", ["클래스 밖에서 내부 상태를 직접 변경한다.", "함께 변경되는 책임을 한곳에 모으고 다른 책임은 분리한다.", "모든 클래스가 같은 전역 변수에 의존하도록 한다.", "클래스 사이의 의존 관계를 가능한 한 많이 만든다."], 2, "응집도는 한 모듈 내부의 책임이 얼마나 밀접하게 관련되는지 나타냅니다. 관련 책임을 모으면 응집도가 높아지고 변경 대상을 찾기 쉬워집니다."],
  [1, "새 기능을 추가한 뒤 기존 로그인 기능이 이전처럼 동작하는지 확인한다. 이때 수행하는 테스트는?", ["부하 테스트", "수용 테스트", "회귀 테스트", "설치 테스트"], 3, "회귀 테스트는 변경이 기존 동작에 의도하지 않은 영향을 주었는지 확인합니다."],
  [2, "수강 테이블의 기본 키가 (학생 번호, 과목 번호)일 때, 과목명이 과목 번호만으로 결정된다. 이 상황에서 제거해야 할 종속은?", ["부분 함수 종속", "이행 함수 종속", "조인 종속", "다치 종속"], 1, "기본 키가 복합 키인 상황에서 비키 속성이 키의 일부에만 의존하면 부분 함수 종속입니다. 제2정규형을 만족하려면 이를 제거해야 합니다."],
  [3, "다음 의사 코드의 실행 결과에서 total 값은?\ntotal = 0\nfor n in [1, 2, 3, 4]:\n    if n % 2 == 0:\n        total = total + n", ["3", "4", "5", "6"], 4, "2로 나눈 나머지가 0인 값은 2와 4입니다. 두 수의 합은 6입니다."],
  [4, "서비스 중단 후 허용할 수 있는 최대 데이터 손실을 30분으로 정했다. 이 목표를 가리키는 용어는?", ["RTO", "RPO", "MTBF", "SLA"], 2, "RPO는 어느 시점의 데이터까지 복구해야 하는지에 대한 목표입니다. RTO는 서비스를 복구하기까지 허용되는 시간 목표입니다."],
].map(([subject, stem, options, answer, explanation], i) => ({id:`sample:${i+1}`, exam:"sample", title:"샘플 연습", number:i+1, subject, stem, options, answer, explanation}));

const $ = (id) => document.getElementById(id);
const content = $("content");
const guestStorageKey = "jeongcheogi-note-v1";
let storageKey = guestStorageKey;
let storageIssue = false;
const accountReady = Promise.resolve();
let data = {bank:{}, records:{}};
try {
  const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
  if (stored?.bank && stored?.records) data = stored;
} catch { storageIssue = true; }

let view = "practice";
let session = null;
let roundReviewExam = null;
let subjectFilter = "all";
let reviewFilter = "pending";
let yearFilter = "all";
let studyHistoryDay = studyDayKey();
let studyHistoryMonth = studyHistoryDay.slice(0,7);
let studyHistorySubject = "all";
let studyDayTimer;
let aiAvailable = null;
let aiProvider = "gemini";
let tutorExpanded = false;
const chats = new Map();
const drafts = new Map();

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
const isGraded = (question) => question?.options?.length === 4 && Number.isInteger(question.answer);
const findQuestion = (id) => originalQuestionCache.get(id) || (Object.hasOwn(data.bank, id) ? data.bank[id] : examples.find((q) => q.id === id));
const sessionQuestion = (id) => session?.demo ? examples.find(q => q.id === id) : findQuestion(id);
const examLink = (id) => {
  const exam = exams.find((exam)=>exam.id === id || `gichulkok-${exam.kokRound}` === id);
  return id?.startsWith("gichulkok-") ? exam?.url : exam?.cbtUrl || exam?.url;
};
const recordFor = (id) => data.records[id] ?? {};
const announce = (message) => { $("notice").textContent = message; };

function refreshStoredData() {
  try {
    const latest = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (latest?.bank && latest?.records) data = latest;
  } catch { storageIssue = true; }
}

function persist(notify = true) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
    storageIssue = false;
    if (notify) window.dispatchEvent(new Event("notebook-changed"));
    return true;
  } catch {
    storageIssue = true;
    return false;
  }
}

function updateRecord(id, change, activity = null) {
  refreshStoredData();
  if (originalQuestionCache.has(id)) data.bank[id] = originalQuestionCache.get(id);
  const now = Date.now();
  data.records[id] = {...recordFor(id), removedAt:null, ...change, updatedAt:now};
  if (activity) data.studyHistory = recordStudyActivity(data.studyHistory, findQuestion(id), activity, now);
  const saved = persist();
  updateMetrics();
  renderDeleteNotice();
  if (!saved) announce("브라우저에 저장하지 못했습니다. 현재 창에서만 기록을 볼 수 있어요.");
  return saved;
}

function updateMetrics() {
  const records = Object.values(data.records).filter((record)=>!record.removedAt);
  const pending = records.filter((record) => record.review === "pending").length;
  const today = studyDayKey();
  $("review-count").textContent = studyEntries(data.studyHistory,today,"reviewed").length;
  $("nav-count").textContent = pending;
  $("nav-count").hidden = pending === 0;
  document.querySelector(".foot").textContent = storageIssue ? "브라우저에 저장하지 못했습니다. 현재 창에서만 기록을 볼 수 있어요." : "학습 기록과 메모는 이 브라우저에 저장됩니다.";
  if ($("study-history-dialog").open) renderStudyHistory();
}

function renderStudyHistory() {
  const today = studyDayKey();
  if (studyHistoryMonth > "2030-12") studyHistoryMonth = "2030-12";
  const day = studyHistoryDay;
  const [year,month] = studyHistoryMonth.split("-").map(Number);
  const totals = studyMonthTotals(data.studyHistory,studyHistoryMonth);
  $("study-history-month").textContent = `${year}년 ${month}월`;
  $("study-month-reviewed").textContent = totals.reviewed;
  $("study-history-next").disabled = studyHistoryMonth >= "2030-12";
  $("study-history-previous").disabled = studyHistoryMonth <= "1970-01";
  const focusedDay = document.activeElement?.dataset.studyDay;
  $("study-calendar").innerHTML = studyCalendarDays(studyHistoryMonth).map(date=>{
    if (!date) return '<span class="study-calendar-blank" aria-hidden="true"></span>';
    const reviewedCount = studyEntries(data.studyHistory,date,"reviewed").length;
    const number = Number(date.slice(-2));
    const future = date > today;
    return `<button type="button" class="study-calendar-day${date === today ? " is-today" : ""}${reviewedCount ? " has-activity" : ""}" data-study-day="${date}" aria-label="${year}년 ${month}월 ${number}일, 복습 ${reviewedCount}개" aria-pressed="${date === day}" ${date === today ? 'aria-current="date"' : ""} ${future ? "disabled" : ""}><span class="study-calendar-number">${number}${date === today ? '<span class="study-today-label">오늘</span>' : ""}</span><span class="study-calendar-count reviewed${reviewedCount ? " has-count" : ""}"><span class="study-count-label">복습</span><strong>${future ? "–" : reviewedCount}</strong></span></button>`;
  }).join("");
  if (focusedDay) $("study-calendar").querySelector(`[data-study-day="${focusedDay}"]`)?.focus({preventScroll:true});
  const entries = studyEntries(data.studyHistory,day,"reviewed");
  $("study-selected-date").textContent = `${Number(day.slice(5,7))}월 ${Number(day.slice(-2))}일`;
  renderStudyHistoryList();
}

function renderStudyHistoryList() {
  const entries = studyEntries(data.studyHistory,studyHistoryDay,"reviewed");
  const filtered = entries.filter(entry=>studyHistorySubject === "all" || entry.subject === Number(studyHistorySubject));
  const focusedSubject = document.activeElement?.dataset.historySubject;
  $("study-history-subjects").innerHTML = [["all","전체"],...subjects.map((name,i)=>[String(i),name])].map(([id,label])=>{
    const count = entries.filter(entry=>id === "all" || entry.subject === Number(id)).length;
    return `<button type="button" class="btn subject-filter" data-history-subject="${id}" aria-label="${label}, ${count}문제" aria-pressed="${studyHistorySubject === id}" aria-controls="study-history-list"><span class="subject-count" aria-hidden="true">${count}</span><span>${label}</span></button>`;
  }).join("");
  if (focusedSubject) $("study-history-subjects").querySelector(`[data-history-subject="${focusedSubject}"]`)?.focus({preventScroll:true});
  const label = studyHistorySubject === "all" ? "전체" : subjects[Number(studyHistorySubject)];
  $("study-history-summary").textContent = `${studyHistoryDay.replaceAll("-", ".")} · ${label} · 복습한 문제 ${filtered.length}문제`;
  $("study-history-list").innerHTML = filtered.length ? filtered.map(entry=>{
    const question = findQuestion(entry.questionId);
    const result = entry.correct === true ? "정답" : entry.correct === false ? "오답" : "복습함";
    return `<article class="study-history-item"><div class="row between"><span class="small dim">${escape(subjects[entry.subject])} · ${escape(entry.title)} · ${entry.number}번</span><span class="state ${entry.correct === false ? "" : "done"}">${result}</span></div><h3>${escape(question?.stem || `${entry.title} ${entry.number}번`)}</h3></article>`;
  }).join("") : `<p class="study-history-empty dim">${studyHistorySubject === "all" ? "이 날짜에 복습한 문제가 없어요." : `이 날짜에 복습한 ${escape(label)} 문제가 없어요.`}</p>`;
}

function openStudyHistory() {
  refreshStoredData();
  studyHistoryDay = studyDayKey();
  studyHistoryMonth = studyHistoryDay.slice(0,7);
  studyHistorySubject = "all";
  $("study-history-details").open = false;
  renderStudyHistory();
  $("study-history-dialog").showModal();
}

function refreshStudyDay() {
  clearTimeout(studyDayTimer);
  refreshStoredData();
  updateMetrics();
  studyDayTimer = setTimeout(refreshStudyDay, studyDayDelay() + 50);
}

$("open-review-history").addEventListener("click",openStudyHistory);
$("close-study-history").addEventListener("click",()=>$("study-history-dialog").close());
function showStudyMonth(month) {
  studyHistoryMonth = month;
  studyHistoryDay = month === studyDayKey().slice(0,7) ? studyDayKey() : `${month}-01`;
  studyHistorySubject = "all";
  $("study-history-details").open = false;
  renderStudyHistory();
}
$("study-history-previous").addEventListener("click",()=>{
  showStudyMonth(shiftStudyMonth(studyHistoryMonth,-1));
});
$("study-history-next").addEventListener("click",()=>{
  showStudyMonth(shiftStudyMonth(studyHistoryMonth,1));
});
$("study-calendar").addEventListener("click",event=>{
  const button = event.target.closest("[data-study-day]");
  if (!button || button.disabled) return;
  studyHistoryDay = button.dataset.studyDay;
  studyHistorySubject = "all";
  $("study-history-details").open = true;
  renderStudyHistory();
});
$("study-history-subjects").addEventListener("click",event=>{
  const button = event.target.closest("[data-history-subject]");
  if (!button) return;
  studyHistorySubject = button.dataset.historySubject;
  renderStudyHistoryList();
});
window.addEventListener("focus",refreshStudyDay);
window.addEventListener("pageshow",refreshStudyDay);
document.addEventListener("visibilitychange",()=>{if(!document.hidden) refreshStudyDay();});

function startSession(ids, label, review = false, index = 0, demo = false) {
  if (!ids.length) return;
  session = {ids, label, review, index, selected:null, result:null, correct:0, completed:false, demo, missed:[]};
  render();
  $("question-heading")?.focus();
}

function startDemo(ids = examples.map(question => question.id), review = false) {
  ++practiceRequest;
  view = "practice";
  roundReviewExam = null;
  if (location.hash !== "#demo") history.pushState(null, "", "#demo");
  startSession(ids, review ? "예시 오답 복습" : "예시 문제", review, 0, true);
}

function navigate(next, updateHistory = true, round = null) {
  ++practiceRequest;
  view = next;
  roundReviewExam = round;
  session = null;
  const hash = round ? `#review/${round.id}` : `#${next}`;
  if (updateHistory && location.hash !== hash) history.pushState(null,"",hash);
  if (round) {
    const saved = savedRoundQuestions(round);
    if (saved.length) {
      startSession(saved, `${round.title} 복습`, true);
      return;
    }
  }
  render();
}

function navigateFromAddress() {
  const hash = location.hash.slice(1);
  if (!hash || hash === "connect") {
    navigate("library", false);
    if (hash === "connect") $("cbt-bookmark").focus();
    return;
  }
  const practiceRoute = /^practice\/(\d{4}-\d{2})\/(all|[0-4])$/.exec(hash);
  if (practiceRoute) { startOriginalRound(practiceRoute[1], practiceRoute[2], false); return; }
  if (hash === "demo") {
    startDemo();
    return;
  }
  if (hash.startsWith("review/")) {
    navigate("review", false, exams.find(exam => exam.id === hash.slice(7)));
    return;
  }
  navigate(["practice", "review", "library"].includes(hash) ? hash : "practice", false);
}

function render() {
  const pageCopy = {
    practice:["문제 풀기", "자체 제작 모의고사를 풀고, 틀린 문제를 과목별로 복습하세요."],
    review:["오답노트", "저장한 문제를 과목별로 찾아 다시 풀어보세요."],
    library:["기출 자료", "회차를 열고 즐겨찾기에서 ‘기출 오답 저장’을 누르면 문제 위에 저장 버튼이 생겨요."],
  };
  [$("page-title").textContent, $("page-description").textContent] = pageCopy[view];
  document.querySelectorAll("[data-nav]").forEach((nav) => nav.setAttribute("aria-current", nav.dataset.nav === view ? "page" : "false"));
  updateMetrics();
  renderDeleteNotice();
  if (session?.completed) { renderSummary(); return; }
  if (session) { renderQuestion(); return; }
  if (view === "practice" && practiceLoading?.request === practiceRequest) { renderPracticeLoading(); return; }
  if (view === "review") {
    if (roundReviewExam) renderRoundReview(roundReviewExam);
    else renderReview();
    return;
  }
  if (view === "practice") {
    renderOriginalLibrary();
    return;
  }
  renderLibrary();
}

function renderSummary() {
  const count = session.ids.length;
  if (session.demo) {
    content.innerHTML = `<section class="card empty demo-workspace"><h2 id="demo-summary" tabindex="-1">${session.review ? "예시 복습 완료" : "예시 풀이 완료"}</h2>
    <p class="dim">${count}문제 중 ${session.correct}문제를 맞혔어요.</p>
    ${session.missed.length ? '<button type="button" class="btn primary" data-demo="retry">틀린 예시 다시 풀기</button>' : ""}
    <button type="button" class="btn" data-demo="start">예시 처음부터 풀기</button>
    <button type="button" class="btn" data-go="library">기출 자료 보기</button></section>`;
    return;
  }
  const gradingCount = session.ids.map(findQuestion).filter(isGraded).length;
  content.innerHTML = `<section class="card empty"><h2>${session.review ? "복습 완료" : "풀이 완료"}</h2>
  <p class="dim">${gradingCount ? `${gradingCount}문제 중 ${session.correct}문제를 맞혔어요.` : `${count}문제의 복습을 마쳤어요.`}</p>
  <button type="button" class="btn primary" data-go="review">오답노트 보기</button>
  <button type="button" class="btn" data-go="practice">모의고사 목록</button></section>`;
}

function renderQuestion() {
  const question = sessionQuestion(session.ids[session.index]);
  const record = recordFor(question.id);
  const demo = session.demo;
  const original = question.id.startsWith("original:");
  const hasGrade = isGraded(question);
  const graded = session.result !== null;
  const source = safeSourceUrl(question.sourceUrl) || examLink(question.exam);
  const title = question.stem || `${question.title} ${question.number}번`;
  const choices = question.options?.map((choice, i) => {
    const value = i+1;
    const state = !graded ? "" : value === question.answer ? "good" : value === session.selected ? "bad" : "";
    const stateLabel = state === "good" ? "정답" : state === "bad" ? "오답" : "";
    return `<button type="button" class="choice ${state}" data-choice="${value}" aria-pressed="${session.selected === value}" ${graded ? "disabled" : ""}><span class="choice-num">${value}</span><span>${escape(choice)}${questionImages(question.optionImages?.[i], `${value}번 보기 그림`,question.optionImageAlts?.[i])}${stateLabel ? `<span class="sr"> ${stateLabel}</span>` : ""}</span></button>`;
  }).join("") ?? "";
  const feedback = graded ? `<div class="feedback ${session.result === "correct" ? "correct" : "wrong"}" role="status"><strong>${session.result === "correct" ? "정답이에요." : `틀렸어요. 정답은 ${question.answer}번이에요.${demo || storageIssue ? "" : " 오답노트에 저장했어요."}`}</strong>${question.explanation ? `\n${escape(question.explanation)}` : ""}</div>` : "";
  content.innerHTML = `<div class="${demo ? "demo-workspace" : "workspace"}">
    <section class="card question" aria-labelledby="question-heading">
      <div class="question-body">
      <div class="row between"><span class="kicker">${escape(session.label)}</span><span class="dim small"><strong>${session.index+1}</strong> / ${session.ids.length} 문제</span></div>
      <div class="progress" role="progressbar" aria-label="풀이 진행" aria-valuemin="0" aria-valuemax="${session.ids.length}" aria-valuenow="${session.index+1}"><i style="width:${(session.index+1)/session.ids.length*100}%"></i></div>
      <div class="row between"><p class="dim small">${escape(subjects[question.subject])} · ${question.number}번${original ? ` · ${escape(question.topic)}` : ""}</p>${demo ? '<p class="dim small">예시 풀이는 저장되지 않아요.</p>' : session.review ? '<button type="button" class="btn ghost" data-go="review">목록으로</button>' : original ? '<button type="button" class="btn ghost" data-go="practice">모의고사 목록</button>' : ""}</div>
      ${original ? '<p class="dim small">자체 제작 연습문제 · 실제 기출 아님</p>' : ""}
      <h2 class="qtext" tabindex="-1" id="question-heading">${escape(title)}</h2>
      ${question.documentId ? `<div class="row strip"><button type="button" class="btn" id="view-upload">첨부 원본 보기</button>${question.needsVisual ? '<span class="source-note">그림·도표는 원본과 함께 확인하세요.</span>' : ""}</div>` : ""}
      ${question.kind === "reconstructed" ? '<p class="source-note">복원문제 · 실제 시험의 표현이나 선택지와 다를 수 있어요.</p>' : ""}
      ${catalogCreditMarkup(question.catalogCredit)}
      ${questionImages(question.images, "문제에 포함된 그림",question.imageAlts)}
      ${choices ? `<div class="choices" role="group" aria-label="선택지">${choices}</div>` : `<p class="helper">기출 원문을 열어 다시 풀고 복습 결과를 표시하세요.</p>`}
      ${feedback}
      </div>
      <div class="row between actions">
        <div class="row">${source ? `<a class="btn" href="${source}" target="_blank" rel="noopener">기출 원문 열기</a>${sourceShareButton(source)}` : ""}${original ? `<button type="button" class="btn" data-save-original ${record.review && !record.removedAt ? "disabled" : ""}>${record.review && !record.removedAt ? "복습에 추가됨" : "복습에 추가"}</button>` : ""}${!demo && !record.removedAt && (data.bank[question.id] || data.records[question.id]) ? `<button type="button" class="btn danger" data-delete="${escape(question.id)}">문제 삭제</button>` : ""}</div>
        <div class="row">${hasGrade ? (graded ? `<button type="button" class="btn primary" id="next-question">${session.index+1 === session.ids.length ? (session.review && !demo ? "목록으로 돌아가기" : "결과 보기") : "다음 문제"}</button>` : `<button type="button" class="btn primary" id="check-answer" ${session.selected === null ? "disabled" : ""}>정답 확인</button>`) : `<button type="button" class="btn" id="keep-pending">아직 어려워요</button><button type="button" class="btn primary" id="mark-reviewed">다시 풀었어요</button>`}</div>
      </div>
    </section>
    ${demo ? "" : `<aside class="stack study-tools" aria-label="학습 도구" id="study-tools">
      <section class="card" aria-labelledby="ai-title" id="ai-panel">
        <div class="title-row"><span class="icon" aria-hidden="true">✦</span><h3 id="ai-title">AI 튜터</h3><button type="button" class="btn ghost tutor-toggle" id="toggle-tutor" aria-label="AI 튜터 확대" title="AI 튜터 확대" aria-expanded="false" aria-controls="ai-panel"><svg class="tutor-expand-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg><svg class="tutor-collapse-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5"/></svg></button></div>
        <p class="dim small">${question.stem ? (question.options ? "질문을 보내면 문제와 선택지가 함께 전달돼요." : "문제 본문이 함께 전달돼요. 선택지가 필요하면 질문에 붙여 넣어 주세요.") : "원문 내용을 질문에 같이 붙여 넣어 주세요."}</p>
        <div class="helper" id="ai-status" role="status"></div>
        <p class="dim small" id="ai-provider-note" hidden></p>
        <div class="pills" aria-label="추천 질문">${["힌트만 알려줘", "핵심 개념 설명해줘", "선택지 비교해줘"].map((hint) => `<button type="button" class="pill" data-hint="${hint}">${hint}</button>`).join("")}</div>
        <div class="chatlog" id="chatlog" aria-label="이 문제의 AI 대화" aria-live="polite"></div>
        <form class="askbar question-area" id="ask-form"><label class="sr" for="ask-input">AI에 질문</label><textarea class="input" id="ask-input" rows="2" maxlength="3000" placeholder="어떤 부분이 헷갈리나요?" enterkeyhint="send" aria-describedby="ask-shortcuts" required></textarea><button type="submit" class="btn primary" id="send-question">전송</button><p class="ask-shortcuts" id="ask-shortcuts">Enter 전송 · Shift+Enter 줄바꿈</p></form>
      </section>
      <section class="card memo-card" aria-labelledby="memo-title">
        <div class="title-row"><span class="icon note" aria-hidden="true">≡</span><h3 id="memo-title">내 메모</h3></div>
        <label class="sr" for="memo-input">문제에 대한 메모</label><textarea class="input question-area" id="memo-input" rows="3" maxlength="4000" placeholder="왜 헷갈렸는지, 다음에 떠올릴 힌트를 적어보세요.">${escape(drafts.get(question.id) ?? record.memo)}</textarea>
        <div class="row between question-area memo-actions"><button type="button" class="btn" id="save-memo">메모 저장</button><span class="status" id="memo-status" role="status"></span></div>
      </section>
    </aside>`}
  </div>`;
  if (demo) return;
  $("memo-input").addEventListener("input", (event) => {
    drafts.set(question.id, event.target.value);
    $("memo-status").textContent = "저장 전";
  });
  $("ask-input").value = getChat(question.id).draft;
  $("ask-input").addEventListener("input", (event) => { getChat(question.id).draft = event.target.value; });
  $("ask-input").addEventListener("keydown", (event) => {
    // Enter confirms Korean IME composition before it can send a message.
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !$("send-question").disabled) $("ask-form").requestSubmit($("send-question"));
  });
  $("ask-form").addEventListener("submit", (event) => { event.preventDefault(); askTutor(question); });
  updateChat(question.id);
  $("toggle-tutor").addEventListener("click", () => setTutorExpanded(!tutorExpanded));
  setTutorExpanded(tutorExpanded);
  content.querySelectorAll(".question-image").forEach((image) => image.addEventListener("error", () => {
    const message = document.createElement("p");
    message.className = "helper";
    message.textContent = "그림을 불러오지 못했어요. 기출 원문 열기로 확인해 주세요.";
    image.replaceWith(message);
  }, {once:true}));
}

function setTutorExpanded(expanded) {
  tutorExpanded = expanded;
  const tools = $("study-tools");
  const button = $("toggle-tutor");
  if (!tools || !button) return;
  // Measure the normal tutor + memo area before occupying that same space.
  // Keep the memo in the DOM so unsaved text survives either toggle.
  tools.classList.remove("is-tutor-expanded");
  tools.style.removeProperty("--tutor-expanded-height");
  const panel = $("ai-panel");
  const suggestions = panel.querySelector(".pills");
  panel.insertBefore(suggestions, $("chatlog"));
  if (expanded) {
    tools.style.setProperty("--tutor-expanded-height", `${tools.getBoundingClientRect().height}px`);
    panel.insertBefore(suggestions, $("ask-form"));
    tools.classList.add("is-tutor-expanded");
  }
  const label = expanded ? "AI 튜터 축소" : "AI 튜터 확대";
  button.setAttribute("aria-expanded", String(expanded));
  button.setAttribute("aria-label", label);
  button.title = label;
}
window.addEventListener("resize", () => { if (tutorExpanded) setTutorExpanded(true); });

function safeSourceUrl(value) {
  if (typeof value !== "string") return "";
  return /^https:\/\/www\.comcbt\.com\/cbt\/(?:page|exam|problem)\/\d+\/(?:\d+\/)?$/.test(value) || /^https:\/\/gichulkok\.com\/jeongbo-cheori-gisa\/202[0-6]-[1-4](?:\/\d{1,3})?\/?$/.test(value) ? value : "";
}

function questionImages(images, label, alts) {
  if (!Array.isArray(images)) return "";
  return images.map((src,i)=>safeQuestionImage(src) ? `<img class="question-image" src="${escape(safeQuestionImage(src))}" alt="${escape(alts?.[i] || label)}" referrerpolicy="no-referrer">` : "").join("");
}

function renderReview() {
  const visible = Object.entries(data.records).map(([id, record])=>({question:findQuestion(id), record})).filter(({question, record}) => question && !record.removedAt && (reviewFilter === "memo" ? !!record.memo : record.review === reviewFilter));
  const filtered = visible.filter(({question}) => subjectFilter === "all" || question.subject === Number(subjectFilter));
  filtered.sort((a,b) => a.question.subject - b.question.subject || b.record.updatedAt - a.record.updatedAt);
  const cards = filtered.map(({question, record}) => `<article class="card record"><div class="row between"><div class="row"><span class="kicker">${escape(subjects[question.subject])}</span><span class="dim small">${escape(question.title)} · ${question.number}번</span></div>${record.review ? `<span class="state ${record.review === "done" ? "done" : ""}">${record.review === "done" ? "복습 완료" : "복습 대기"}</span>` : ""}</div>
    <h3 class="question-area">${escape(question.stem || `${question.title} ${question.number}번`)}</h3>${question.provider === "gichulkok" ? `<p class="source-note">기출콕 · ${question.kind === "reconstructed" ? "복원문제" : "공개 기출"}</p>` : ""}${record.memo ? `<p class="dim small">${escape(record.memo)}</p>` : ""}
    <div class="row"><button type="button" class="btn" data-review="${escape(question.id)}">${reviewFilter === "memo" ? "문제와 메모 보기" : "다시 풀기"}</button><button type="button" class="btn danger" data-delete="${escape(question.id)}">문제 삭제</button></div></article>`).join("");
  content.innerHTML = `<section aria-label="저장한 문제"><div class="row filters" aria-label="오답 상태">
    ${[["pending","복습 대기"],["done","복습 완료"]].map(([id,label])=>`<button type="button" class="btn" data-review-filter="${id}" aria-pressed="${reviewFilter===id}">${label}</button>`).join("")}
    </div>
    <div class="row filters subject-filters" aria-label="과목">${[["all","전체"],...subjects.map((name,i)=>[String(i),name])].map(([id,label])=>{const count=visible.filter(({question})=>id==="all"||question.subject===Number(id)).length;return `<button type="button" class="btn subject-filter" data-subject="${id}" aria-label="${label}, ${count}문제" aria-pressed="${subjectFilter===id}"><span class="subject-count" aria-hidden="true">${count}</span><span>${label}</span></button>`;}).join("")}</div>
    ${filtered.length ? `<div class="collection">${cards}</div>` : `<section class="card empty"><h2>표시할 문제가 없어요</h2><p class="dim">문제를 틀리거나 복습에 추가하면 여기에 표시됩니다.</p><button class="btn" type="button" data-go="practice">모의고사 풀기</button></section>`}</section>`;
}

function isFromRound(question, exam) {
  return question.exam === exam.id || question.exam === `gichulkok-${exam.kokRound}`;
}

function savedRoundQuestions(exam) {
  return Object.values(data.bank).filter(question => {
    const record = recordFor(question.id);
    return isFromRound(question, exam) && !record.removedAt && ["pending", "done"].includes(record.review);
  }).sort((a,b) => a.number - b.number).map(question => question.id);
}

function renderRoundReview(exam) {
  const body = exam.ref ? `<form id="round-review-form" class="question-area">
    <label for="round-review-number">CBT 문제 번호</label>
    <div class="row"><input class="input" id="round-review-number" name="number" type="number" min="1" max="100" value="1" required>
    <button type="submit" class="btn primary">복습 열기</button></div>
    <p data-round-status class="status" role="status"></p>
    </form>` : `<a class="btn" href="${escape(exam.url)}" target="_blank" rel="noopener">기출콕 원문 열기</a>`;
  content.innerHTML = `<section class="card"><div class="row between"><h2 tabindex="-1" id="round-review-title">${escape(exam.title)} 복습</h2>
    <button type="button" class="btn ghost" data-go="library">기출 자료로</button></div>
    <p class="dim question-area">이 회차에서 저장한 문제가 아직 없어요.</p>
    ${body}</section>`;
}

function examHasAnsweredQuestion(exam, bank, records) {
  return Object.values(bank || {}).some(q => isFromRound(q, exam) && records?.[q.id]?.answered === true && !records[q.id].removedAt);
}

function yearFilters(label) {
  const years = [...new Set(exams.map(exam => String(exam.year)))];
  return `<div class="row filters" aria-label="${escape(label)}">${["all", ...years].map(year =>
    `<button type="button" class="btn" data-year="${year}" aria-pressed="${yearFilter === year}">${year === "all" ? "전체" : year+"년"}</button>`
  ).join("")}</div>`;
}

function renderLibrary() {
  const rounds = exams.filter(exam => yearFilter === "all" || exam.year === Number(yearFilter));
  const cards = rounds.map(exam => {
    const saved = savedRoundQuestions(exam).length;
    const answered = examHasAnsweredQuestion(exam, data.bank, data.records);
    const restored = exam.kind === "reconstructed";
    return `<article class="card exam-card source-round${answered ? " has-answered" : ""}" data-exam-round="${escape(exam.kokRound)}">
      <div class="row between"><h3>${escape(exam.title)}</h3>
        <span class="source-badge${restored ? " reconstructed" : ""}">${restored ? "복원문제" : "공개 기출"}</span>
      </div>
      <div class="row source-actions">
        <a class="btn primary" href="${escape(exam.url)}/study" target="_blank" rel="noopener noreferrer">기출콕에서 풀기</a>
        ${exam.cbtUrl ? `<a class="btn" href="${escape(exam.cbtUrl)}" target="_blank" rel="noopener noreferrer">CBT에서 풀기</a>` : ""}
      </div>
      <a class="source-first small" href="${escape(exam.url)}/1" target="_blank" rel="noopener noreferrer">기출콕 1번 문제 바로 열기 ↗</a>
      ${saved ? `<button type="button" class="btn" data-round-review="${escape(exam.id)}">저장한 ${saved}문제 복습</button>` : ""}
    </article>`;
  }).join("");
  content.innerHTML = `<section aria-labelledby="source-library-title">
    <div class="card bookmark-setup strip">
      <a class="btn primary" draggable="true" id="cbt-bookmark" aria-describedby="bookmark-instructions">기출 오답 저장</a>
      <div id="bookmark-instructions"><strong>이 버튼을 즐겨찾기 모음으로 한 번만 끌어 놓으세요.</strong>
        <p class="small dim">즐겨찾기 모음이 안 보이면 Ctrl + Shift + B를 누르세요.</p>
      </div>
      <button type="button" class="btn" id="bookmark-help" aria-haspopup="dialog">사용 방법</button>
    </div>
    <div class="row between subhead"><h2 id="source-library-title">2020~2026년 회차별 문제</h2>
      <div class="row"><button type="button" class="btn" id="open-cbt-paste">CBT 문제 추가</button>
        <button type="button" class="btn" id="open-import">문제 파일 가져오기</button></div>
    </div>
    ${yearFilters("기출 연도")}
    <p class="small dim strip" role="status">${rounds.length}개 회차 · 정답을 확인한 뒤 ‘내 오답노트에 저장’을 누르면 바로 복습할 수 있어요.</p>
    <div class="library" id="source-catalog">${cards}</div>
  </section>`;
  const bookmark = $("cbt-bookmark");
  bookmark.href = "javascript:" + encodeURIComponent(studyBookmarkletCode(location.origin));
  const showHelp = event => {
    event.preventDefault();
    $("bookmark-status").textContent = "";
    $("bookmark-dialog").showModal();
  };
  bookmark.addEventListener("click", showHelp);
  $("bookmark-help").addEventListener("click", showHelp);
}

$("copy-bookmark").addEventListener("click", async () => {
  const code = $("cbt-bookmark").href;
  try {
    await navigator.clipboard.writeText(code);
    $("bookmark-status").textContent = "복사했어요. 즐겨찾기 편집 창의 URL 칸에 붙여 넣으세요.";
  } catch {
    const field = $("bookmark-code");
    field.hidden = false;
    field.value = code;
    field.select();
    $("bookmark-status").textContent = "선택된 내용을 Ctrl + C로 복사하세요.";
  }
});

function nextQuestion() {
  let next = session.index + 1;
  while (next < session.ids.length && (!sessionQuestion(session.ids[next]) ||
    (!session.demo && !session.originalRound && recordFor(session.ids[next]).removedAt))) next++;
  if (next >= session.ids.length) {
    if (session.review && !session.demo) {
      navigate("review");
      content.querySelector(`[data-review-filter="${reviewFilter}"]`)?.focus();
      announce("선택한 목록의 마지막 문제까지 확인했어요.");
      return;
    }
    session.completed = true;
  }
  else { session.index = next; session.selected = null; session.result = null; }
  render();
  ($("question-heading") ?? $("demo-summary") ?? content.querySelector("button"))?.focus();
}

// Keep the data recoverable, but show undo only for this tab's latest deletion.
let pendingDeleteId = null;
let recentDeletion = null;
let deleteNoticeTimer;

function renderDeleteNotice() {
  const notice = $("delete-notice");
  const active = recentDeletion && Date.now() < recentDeletion.expiresAt && recordFor(recentDeletion.id).removedAt === recentDeletion.removedAt;
  notice.hidden = !active;
  if (!active) {
    if (notice.contains(document.activeElement)) content.querySelector("button")?.focus({preventScroll:true});
    notice.replaceChildren();
    return;
  }
  if (!notice.children.length) notice.innerHTML = `<p>문제를 삭제했어요.</p><button type="button" class="btn" id="undo-delete">삭제 취소</button>`;
}

function openDeleteQuestion(id) {
  refreshStoredData();
  const question = findQuestion(id);
  if (!question || recordFor(id).removedAt) return;
  pendingDeleteId = id;
  $("delete-question-name").textContent = `${question.title} · ${question.number}번`;
  $("delete-error").textContent = "";
  $("delete-dialog").showModal();
}

$("cancel-delete").addEventListener("click",()=>$("delete-dialog").close());
$("delete-dialog").addEventListener("close",()=>{pendingDeleteId=null;});
$("confirm-delete").addEventListener("click",()=>{
  const id = pendingDeleteId;
  if (!id) return;
  refreshStoredData();
  const previous = data.records[id];
  data.records[id] = {...previous,removedAt:Date.now()};
  if (!persist()) {
    if (previous) data.records[id]=previous;
    else delete data.records[id];
    $("delete-error").textContent = "삭제를 저장하지 못했어요. 다시 시도해 주세요.";
    return;
  }
  recentDeletion = {id,removedAt:data.records[id].removedAt,expiresAt:Date.now()+5000};
  clearTimeout(deleteNoticeTimer);
  deleteNoticeTimer = setTimeout(()=>{recentDeletion=null;renderDeleteNotice();},5000);
  $("delete-dialog").close();
  navigate("review");
  $("undo-delete")?.focus();
});

function undoDeleteQuestion() {
  refreshStoredData();
  const id = recentDeletion?.id;
  if (!id || Date.now() >= recentDeletion.expiresAt || recordFor(id).removedAt !== recentDeletion.removedAt) {render();return;}
  const previous = data.records[id];
  data.records[id] = {...previous,removedAt:null,review:previous.review || "pending"};
  if (!persist()) {
    data.records[id]=previous;
    announce("복원 내용을 저장하지 못했어요. 다시 시도해 주세요.");
    return;
  }
  clearTimeout(deleteNoticeTimer);
  recentDeletion=null;
  subjectFilter="all";
  reviewFilter=data.records[id].review;
  navigate("review");
  announce("문제와 메모, 풀이 기록을 복원했어요.");
  content.querySelector(`[data-review="${CSS.escape(id)}"]`)?.focus();
}

function checkAnswer(question) {
  const correct = session.selected === question.answer;
  if (correct) session.correct++;
  session.result = correct ? "correct" : "wrong";
  if (session.demo) {
    if (!correct) session.missed.push(question.id);
  } else {
    refreshStoredData();
    const record = recordFor(question.id);
    const activeReview = !record.removedAt && ["pending", "done"].includes(record.review);
    updateRecord(question.id, {answered:true, review:correct ? (activeReview ? "done" : undefined) : "pending"}, {answered:true,reviewed:activeReview,correct});
  }
  render();
  $("next-question").focus();
}

const recordForm = $("record-form");
const recordDialog = $("record-dialog");
const recordFields = recordForm.elements;
recordFields.exam.innerHTML = exams.map(({id,title})=>`<option value="${id}">${escape(title)}</option>`).join("");
recordFields.subject.innerHTML = `<option value="">과목 선택</option>${subjects.map((name,i)=>`<option value="${i}">${escape(name)}</option>`).join("")}`;
recordFields.number.addEventListener("input", () => {
  const number = Number(recordFields.number.value);
  if (number >= 1 && number <= 100) recordFields.subject.value = Math.floor((number-1)/20);
});

function openRecord(exam) {
  recordForm.reset();
  recordForm.querySelector("details").open = false;
  $("record-error").textContent = "";
  if (exam) recordFields.exam.value = exam;
  recordDialog.showModal();
}

$("close-record").addEventListener("click", () => recordDialog.close());
recordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const exam = exams.find(({id})=>id===recordFields.exam.value);
  const number = Number(recordFields.number.value);
  const id = `${exam.id}:${number}`;
  const prior = findQuestion(id);
  const stem = recordFields.stem.value.trim();
  const options = recordFields.options.value.split(/\r?\n/).map((option)=>option.trim()).filter(Boolean);
  const answer = Number(recordFields.answer.value);
  if ((options.length || answer) && (!stem || options.length !== 4 || !answer)) {
    $("record-error").textContent = "앱에서 채점하려면 문제 본문, 선택지 4개, 정답 번호를 모두 입력해 주세요.";
    return;
  }
  refreshStoredData();
  data.bank[id] = {...prior, id, exam:exam.id, title:exam.title, kind:exam.kind, number, subject:Number(recordFields.subject.value), stem:stem || prior?.stem || "", options:options.length ? options : prior?.options, answer:answer || prior?.answer, explanation:options.length ? undefined : prior?.explanation};
  persist();
  const memo = recordFields.memo.value.trim() || recordFor(id).memo;
  const saved = updateRecord(id, {memo, review:"pending"});
  recordDialog.close();
  subjectFilter = "all";
  reviewFilter = "pending";
  navigate("review");
  announce(saved ? "기출 오답을 저장했어요." : "브라우저 저장 공간을 사용할 수 없어 현재 창에만 추가했어요.");
  content.querySelector("[data-review]")?.focus();
});

const importDialog = $("import-dialog");
$("close-import").addEventListener("click", () => importDialog.close());

function parseBank(raw) {
  if (!raw || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(raw.exam ?? "") || raw.exam === "sample" || typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 100 || !Array.isArray(raw.questions) || raw.questions.length < 1 || raw.questions.length > 300) {
    throw new Error("문제 묶음 이름과 가져올 문제를 확인해 주세요.");
  }
  const numbers = new Set();
  return raw.questions.map((row, index) => {
    const subject = subjects.indexOf(row?.subject);
    if (!row || !Number.isInteger(row.number) || row.number < 1 || row.number > 300 || numbers.has(row.number) || subject < 0 || typeof row.stem !== "string" || !row.stem.trim() || row.stem.length > 3500 || !Array.isArray(row.options) || row.options.length !== 4 || row.options.some((value)=>typeof value !== "string" || !value.trim() || value.length > 1500) || !Number.isInteger(row.answer) || row.answer < 1 || row.answer > 4 || (row.explanation != null && (typeof row.explanation !== "string" || row.explanation.length > 4000))) {
      throw new Error(`${index+1}번째 항목의 문항 번호, 과목, 본문, 선택지 4개와 정답 번호를 확인해 주세요.`);
    }
    numbers.add(row.number);
    return {id:`${raw.exam}:${row.number}`, exam:raw.exam, title:raw.title.trim(), number:row.number, subject, stem:row.stem.trim(), options:row.options.map((option)=>option.trim()), answer:row.answer, explanation:row.explanation?.trim()};
  });
}

function getChat(id) {
  if (!chats.has(id)) chats.set(id,{messages:[], draft:"", pending:false, error:""});
  return chats.get(id);
}

function updateChat(id) {
  if (session?.ids[session.index] !== id || !$("ai-status")) return;
  const chat = getChat(id);
  $("ai-status").textContent = chat.error || (chat.pending ? (aiAvailable === true ? "답변을 작성하고 있어요." : "AI 서버에 연결 중이에요. 첫 질문은 1분 정도 더 걸릴 수 있어요.") : "");
  $("ai-status").hidden = !$("ai-status").textContent;
  $("ai-provider-note").hidden = false;
  $("ai-provider-note").textContent = aiProvider === "gemini" ? "Gemini가 답변해요. 무료 API의 질문과 답변은 Google의 제품 개선에 사용될 수 있어요. 개인정보는 입력하지 마세요." : "OpenAI가 답변해요.";
  $("ask-form").hidden = false;
  $("ai-panel").querySelector(".pills").hidden = false;
  $("send-question").disabled = chat.pending;
  $("chatlog").innerHTML = chat.messages.map(({role,text}) => `<div class="chat ${role}"><strong>${role === "user" ? "나" : "AI 튜터"}</strong>${escape(text)}</div>`).join("");
  $("chatlog").scrollTop = $("chatlog").scrollHeight;
}

async function askTutor(question) {
  const chat = getChat(question.id);
  const message = $("ask-input").value.trim();
  if (!message || chat.pending) return;
  const selected = session.selected;
  const revealed = !!session.result;
  const history = chat.messages.slice(-6).map(({role,text})=>({role,text}));
  chat.error = "";
  chat.pending = true;
  chat.messages.push({role:"user",text:message});
  chat.draft = "";
  $("ask-input").value = "";
  updateChat(question.id);
  try {
    await ensureAiConnection();
    updateChat(question.id);
    const response = await fetch("/api/tutor", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({question:{subject:subjects[question.subject],title:question.title, number:question.number, stem:question.stem, options:question.options, selected, answer:revealed ? question.answer : null}, message, history}), signal:AbortSignal.timeout(65000)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "AI 연결에 문제가 생겼어요. 다시 시도해 주세요.");
    chat.messages.push({role:"assistant",text:result.answer});
  } catch (error) {
    chat.messages.pop();
    chat.draft ||= message;
    chat.error = error instanceof TypeError ? "AI 서버에 연결할 수 없어요. 다시 시도해 주세요." : error.message;
    const input = $("ask-input");
    if (session?.ids[session.index] === question.id && input && !input.value) input.value = chat.draft;
  } finally {
    chat.pending = false;
    updateChat(question.id);
  }
}

document.addEventListener("click", (event) => {
  const control = event.target.closest("button");
  if (!control) return;
  const fields = control.dataset;
  if (fields.demo === "start") { startDemo(); return; }
  if (fields.demo === "retry" && session?.demo && session.missed.length) { startDemo(session.missed, true); return; }
  if (fields.delete) {openDeleteQuestion(fields.delete);return;}
  if (control.id === "undo-delete") {undoDeleteQuestion();return;}
  if (fields.nav || fields.go) { navigate(fields.nav || fields.go); return; }
  if (fields.roundReview) {
    const exam = exams.find(exam => exam.id === fields.roundReview);
    if (exam) {
      refreshStoredData();
      navigate("review", true, exam);
      $("round-review-title")?.focus();
    }
    return;
  }
  if (fields.record !== undefined) { openRecord(fields.record); return; }
  if (fields.subject !== undefined || fields.reviewFilter !== undefined) {
    const key = fields.subject !== undefined ? "subject" : "reviewFilter";
    if (key === "subject") subjectFilter = fields.subject;
    else reviewFilter = fields.reviewFilter;
    render();
    [...content.querySelectorAll("button")].find((button)=>button.dataset[key] === fields[key])?.focus();
    return;
  }
  if (fields.review) {
    const ids = [...new Set([...content.querySelectorAll(".collection [data-review]")].map((button)=>button.dataset.review))];
    if (!ids.includes(fields.review)) ids.push(fields.review);
    startSession(ids, "오답 복습", true, ids.indexOf(fields.review));
    return;
  }
  if (control.id === "open-import") { openImportDialog(); return; }
  const question = session && sessionQuestion(session.ids[session.index]);
  if (!question) return;
  if (control.hasAttribute("data-save-original") && question.id.startsWith("original:")) {
    const saved = updateRecord(question.id, {review:"pending"});
    render(); if (saved) announce("복습에 추가했어요."); return;
  }
  if (fields.choice !== undefined && !session.result) {
    session.selected = Number(fields.choice);
    content.querySelectorAll("[data-choice]").forEach((choice)=>choice.setAttribute("aria-pressed",String(choice === control)));
    $("check-answer").disabled = false;
  }
  if (control.id === "check-answer" && session.selected !== null && !session.result) checkAnswer(question);
  if (control.id === "next-question") nextQuestion();
  if (control.id === "keep-pending" || control.id === "mark-reviewed") {
    updateRecord(question.id,{review:control.id === "mark-reviewed" ? "done" : "pending"});
    nextQuestion();
  }
  if (control.id === "save-memo") {
    const memo = $("memo-input").value.trim();
    const saved = updateRecord(question.id,{memo});
    if (saved) drafts.delete(question.id);
    $("memo-status").textContent = saved ? "저장했어요" : "현재 창에만 반영했어요";
  }
  if (fields.hint) { $("ask-input").value = fields.hint; getChat(question.id).draft = fields.hint; $("ask-input").focus(); }
});

document.querySelector(".brand").addEventListener("click", (event)=>{event.preventDefault(); navigate("practice");});
window.addEventListener("popstate", navigateFromAddress);

window.addEventListener("storage", (event) => {
  if (event.key !== storageKey) return;
  refreshStoredData();
  updateMetrics();
  if (session && !session.demo && (!findQuestion(session.ids[session.index]) || (!session.originalRound && recordFor(session.ids[session.index]).removedAt))) navigate("review");
  else if (!session) render();
  else renderDeleteNotice();
});
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#capture=")) Promise.resolve(accountReady).then(()=>captureFromAddress());
});

navigateFromAddress();
refreshStudyDay();
