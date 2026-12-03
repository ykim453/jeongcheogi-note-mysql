function readCbtProblemLink(input) {
  const firstWord = input.trim().split(/\s+/, 1)[0];
  const address = /^(?:www\.)?comcbt\.com\//i.test(firstWord) ? `https://${firstWord}` : firstWord;
  let url;
  try { url = new URL(address); } catch { /* Show the same help for any invalid address. */ }
  const path = url?.pathname.match(/^\/cbt\/problem\/([1-9]\d{0,9})\/([1-9]\d{0,2})\/?$/);
  if (!path || url.protocol !== "https:" || !["www.comcbt.com", "comcbt.com"].includes(url.hostname) || url.username || url.password || url.port) {
    throw new Error("CBT의 개별 문제 주소를 붙여넣어 주세요. ‘AI 질문용 복사’로 복사한 내용도 가능해요.");
  }

  const number = Number(path[2]);
  const exam = exams.find(round => round.ref === Number(path[1]));
  if (!exam || number > 100) throw new Error("기출 자료에 CBT 링크가 있는 회차의 1~100번 문제를 추가할 수 있어요.");
  return makeCbtQuestion(exam, number);
}

function makeCbtQuestion(exam, number) {
  return {
    id: `${exam.id}:${number}`, exam: exam.id, title: exam.title, kind: exam.kind, number,
    subject: Math.floor((number - 1) / 20), provider: "comcbt",
    sourceUrl: `https://www.comcbt.com/cbt/problem/${exam.ref}/${number}/`
  };
}

function readPastedCbtQuestion(input, selectedAnswer) {
  const text = input.trim();
  if (!text) return {};

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const footer = lines.findIndex(line => /^\s*(?:정답(?:\s*번호)?|정답률)\s*[:：]|^\s*[<〈]\s*문제\s*해설/.test(line));
  const body = footer < 0 ? lines : lines.slice(0, footer);
  const answerMatch = footer < 0 ? null : lines[footer].match(/^\s*정답(?:\s*번호)?\s*[:：]\s*\[?([1-4①②③④])\]?\s*(?:번)?\s*$/);
  const copiedAnswer = answerMatch ? (Number(answerMatch[1]) || "①②③④".indexOf(answerMatch[1]) + 1) : 0;

  // Start at the fourth choice so a leading question number stays in the stem.
  const starts = [];
  for (let i = body.length - 1, next = 4; i > 0 && next > 0; i--) {
    const match = body[i].match(/^[\t \u00a0]*(?:([1-4])[.)]|([①②③④]))[\t \u00a0]*(.*)$/);
    if (!match) continue;
    const number = match[1] ? Number(match[1]) : "①②③④".indexOf(match[2]) + 1;
    if (number === next) starts[--next] = { index: i, text: match[3] };
  }
  if (!starts[0]) throw new Error("문제 본문 아래에 1번부터 4번까지의 선택지가 차례로 들어 있는지 확인해 주세요.");

  const stem = body.slice(0, starts[0].index).join("\n").trim();
  const options = starts.map(({ index, text }, i) => [text, ...body.slice(index + 1, starts[i + 1]?.index)].join("\n").trim());
  if (!stem || stem.length > 3500 || options.some(option => !option || option.length > 1500)) {
    throw new Error("본문과 선택지 4개를 확인해 주세요. 그림이 있는 문제는 주소만 저장해 두고 원문에서 복습할 수 있어요.");
  }
  const answer = Number(selectedAnswer) || copiedAnswer;
  if (![1, 2, 3, 4].includes(answer)) throw new Error("앱에서 채점할 정답 번호를 선택해 주세요.");
  return { stem, options, answer, catalogCredit: undefined };
}

const cbtPasteDialog = $("cbt-paste-dialog");
const cbtPasteForm = $("cbt-paste-form");
const cbtPasteError = $("cbt-paste-error");
let cbtPasteGeneration = 0;
const cbtGridDialog = $("cbt-grid-dialog");
const cbtGridError = $("cbt-grid-error");
let cbtGridExam = null;
let cbtGridGeneration = 0;
let cbtGridBusy = false;

$("close-cbt-paste").addEventListener("click", () => cbtPasteDialog.close());
$("close-cbt-grid").addEventListener("click", () => cbtGridDialog.close());

document.addEventListener("click", async event => {
  const pickRound = event.target.closest("[data-cbt-round]");
  if (pickRound) {
    cbtGridExam = exams.find(exam => exam.id === pickRound.dataset.cbtRound && exam.ref);
    if (!cbtGridExam) return;
    cbtGridGeneration++;
    cbtGridBusy = false;
    $("cbt-grid-title").textContent = `${cbtGridExam.title} CBT 문항 선택`;
    cbtGridError.textContent = "";
    $("cbt-grid").innerHTML = Array.from({length:100}, (_, index) =>
      `<button type="button" class="btn" data-cbt-number="${index + 1}">${index + 1}번</button>`).join("");
    cbtGridDialog.showModal();
    return;
  }

  const pickQuestion = event.target.closest("[data-cbt-number]");
  if (pickQuestion && cbtGridDialog.open && cbtGridExam && !cbtGridBusy) {
    const generation = cbtGridGeneration;
    const isCurrent = () => cbtGridDialog.open && generation === cbtGridGeneration;
    cbtGridBusy = true;
    cbtGridError.textContent = "문항을 여는 중이에요.";
    try {
      await openCbtReview(makeCbtQuestion(cbtGridExam, Number(pickQuestion.dataset.cbtNumber)), {}, isCurrent, cbtGridDialog);
    } catch (error) {
      if (isCurrent()) cbtGridError.textContent = error.message;
    } finally {
      if (generation === cbtGridGeneration) cbtGridBusy = false;
    }
    return;
  }

  if (!event.target.closest("#open-cbt-paste")) return;
  cbtPasteGeneration++;
  cbtPasteForm.reset();
  cbtPasteForm.querySelector("details").open = false;
  cbtPasteError.textContent = "";
  cbtPasteDialog.showModal();
});

async function openCbtReview(question, fields, isCurrent, dialog) {
  await Promise.resolve(accountReady);
  if (!isCurrent()) return;
  const key = storageKey;

  let lookup = null;
  if (!fields.stem && !isGraded(findQuestion(question.id)) && typeof readCbtCatalogQuestion === "function") {
    const examRef = exams.find(exam => exam.id === question.exam)?.ref;
    lookup = await readCbtCatalogQuestion(examRef, question.number);
    if (!isCurrent() || key !== storageKey) return;
  }

  const save = () => {
    if (!isCurrent() || key !== storageKey) return false;
    refreshStoredData();
    const previous = data;
    const now = Date.now();
    const existing = data.bank[question.id];
    const original = !isGraded(existing) ? lookup?.question : null;
    const item = { ...existing, ...question, ...original, ...fields, updatedAt: now };
    const prior = recordFor(question.id);
    const record = { ...prior, review: prior.review || "pending", removedAt: null, updatedAt: now };
    data = { ...data, bank: { ...data.bank, [item.id]: item }, records: { ...data.records, [item.id]: record } };
    if (persist()) return true;
    data = previous;
    throw new Error("저장 공간을 사용할 수 없어요. 공간을 확보한 뒤 다시 시도해 주세요.");
  };

  const saved = navigator.locks ? await navigator.locks.request(key, save) : save();
  if (!saved) return;
  dialog.close();
  subjectFilter = "all";
  reviewFilter = recordFor(question.id).review;
  view = "review";
  if (location.hash !== "#review") history.pushState(null, "", "#review");
  startSession([question.id], "오답 복습", true);
  announce(isGraded(findQuestion(question.id)) ? "앱에서 풀 수 있는 문항을 열었어요." :
    lookup?.unavailable ? "등록된 문제를 확인하지 못했어요. CBT 원문을 열어 복습할 수 있어요." :
    "등록된 문제 본문이 없어요. CBT 원문에서 복습할 수 있어요.");
}

cbtPasteForm.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = $("save-cbt-paste");
  if (submit.disabled) return;
  const generation = cbtPasteGeneration;
  const isCurrent = () => cbtPasteDialog.open && generation === cbtPasteGeneration;
  submit.disabled = true;
  cbtPasteError.textContent = "";
  try {
    const question = readCbtProblemLink($("cbt-paste-link").value);
    const fields = readPastedCbtQuestion($("cbt-paste-text").value, $("cbt-paste-answer").value);
    await openCbtReview(question, fields, isCurrent, cbtPasteDialog);
  } catch (error) {
    if (isCurrent()) cbtPasteError.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
