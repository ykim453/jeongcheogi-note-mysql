function validateCapturedQuestion(raw) {
  if (!raw || !["comcbt","gichulkok"].includes(raw.provider) || typeof raw.examId !== "string" || !Number.isInteger(raw.number) || raw.number < 1 || raw.number > 100 || raw.subject !== Math.floor((raw.number-1)/20) || typeof raw.title !== "string" || raw.title.length > 250 || typeof raw.stem !== "string" || !raw.stem.trim() || raw.stem.length > 8000 || !Array.isArray(raw.options) || raw.options.length !== 4 || raw.options.some((value) => typeof value !== "string" || value.length > 6000) || !Number.isInteger(raw.answer) || raw.answer < 1 || raw.answer > 4) {
    throw new Error("문제 내용을 읽지 못했어요. 기출 화면에서 정답을 확인하고 저장 버튼을 다시 눌러 주세요.");
  }
  const isKok = raw.provider === "gichulkok";
  const knownExam = exams.find((exam)=>isKok ? exam.kokRound === raw.examId : exam.ref === Number(raw.examId));
  if (isKok ? !knownExam : !/^\d{1,10}$/.test(raw.examId)) throw new Error("지원하는 기출 회차가 아니에요.");
  const sanitizeImages = (value) => {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > 12) throw new Error("문제 그림을 확인하지 못했어요.");
    return value.map((src) => {
      const safe = safeQuestionImage(src);
      if (!safe) throw new Error("문제 그림 주소가 올바르지 않아요.");
      return safe;
    });
  };
  const images = sanitizeImages(raw.images);
  const optionImages = [0,1,2,3].map((i) => sanitizeImages(raw.optionImages?.[i]));
  const alts = (value,list)=>list.map((_,i)=>typeof value?.[i] === "string" ? value[i].slice(0,2000) : "문제 그림");
  if (raw.options.some((value,i) => !value.trim() && !optionImages[i].length)) throw new Error("선택지 내용이 빠져 있어요. 기출 원문에서 다시 저장해 주세요.");
  // Keep different providers separate, even if the round and question number match.
  const exam = isKok ? `gichulkok-${knownExam.kokRound}` : knownExam?.id || `cbt-${raw.examId}`;
  const title = knownExam?.title || raw.title.replace(/^정보처리기사\s*필기\s*기출문제\s*/, "").replace(/\s*\(정답,?\s*해설\).*$/, "").trim();
  return {
    id:`${exam}:${raw.number}`, exam, title, number:raw.number, subject:raw.subject,
    stem:raw.stem.trim(), options:raw.options.map((option)=>option.trim()), answer:raw.answer,
    images, optionImages, imageAlts:alts(raw.imageAlts,images), optionImageAlts:optionImages.map((list,i)=>alts(raw.optionImageAlts?.[i],list)),
    provider:raw.provider, kind:knownExam?.kind || "past",
    sourceUrl:isKok ? `${knownExam.url}/${raw.number}` : `https://www.comcbt.com/cbt/problem/${raw.examId}/${raw.number}/`,
    updatedAt:Date.now(),
  };
}

async function captureFromAddress() {
  if (!location.hash.startsWith("#capture=")) return false;
  const encoded = location.hash.slice(9);
  let question;
  try {
    if (encoded.length > 100000) throw new Error("문제 내용이 너무 길어요.");
    question = validateCapturedQuestion(JSON.parse(decodeURIComponent(encoded)));
    const save = () => {
      refreshStoredData();
      const previous = data.bank[question.id];
      data.bank[question.id] = {...previous, ...question};
      // Keep an existing memo when the same question is captured again.
      const before = recordFor(question.id);
      data.records[question.id] = {...before, removedAt:null, review:"pending", updatedAt:Date.now()};
      if (!persist()) throw new Error("브라우저 저장 공간이 부족해요. 아래 버튼으로 저장을 다시 시도해 주세요.");
    };
    if (navigator.locks) await navigator.locks.request(storageKey, save);
    else save();
    history.replaceState(null,"","#review");
    view = "review";
    subjectFilter = "all";
    reviewFilter = "pending";
    session = null;
    render();
    const banner = document.createElement("section");
    banner.className = "card capture-result strip";
    banner.setAttribute("role","status");
    banner.innerHTML = `<div><h2>${escape(question.title)} ${question.number}번 저장 완료</h2><p class="dim">${escape(subjects[question.subject])} 오답노트에 저장했어요. 다음에 이 브라우저로 접속해 복습할 수 있어요.</p></div><button type="button" class="btn primary" data-review="${escape(question.id)}">지금 다시 풀기</button>`;
    content.prepend(banner);
    banner.querySelector("button").focus();
  } catch (error) {
    view = "review";
    session = null;
    render();
    const banner = document.createElement("section");
    banner.className = "card capture-result strip";
    const text = document.createElement("p");
    text.className = "error";
    text.textContent = error.message;
    banner.append(text);
    if (question) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn primary";
      retry.textContent = "저장 다시 시도";
      retry.addEventListener("click", captureFromAddress);
      banner.append(retry);
    }
    content.prepend(banner);
  }
  return true;
}

function renderConnection() {
  content.innerHTML = `<section class="card connection-card">
    <span class="kicker">기출콕 · 전자문제집 CBT</span>
    <h2 class="question-area">문제 옆에 저장 버튼 붙이기</h2>
    <p>아래 <strong>기출 오답 저장</strong> 버튼을 브라우저의 즐겨찾기 모음으로 한 번 끌어 놓으세요. 기존 ‘CBT 오답 저장’을 등록했다면 이 새 버튼으로 교체해 주세요.</p>
    <div class="bookmark-target"><a class="btn primary" id="cbt-bookmark" draggable="true">기출 오답 저장</a><p class="small dim">즐겨찾기 모음이 안 보이면 Ctrl + Shift + B를 누르세요.</p></div>
    <ol class="connection-steps"><li>기출 자료에서 원하는 회차를 엽니다. 기출콕은 <strong>학습 모드 또는 개별 문제</strong>, CBT는 <strong>문제와 답 보기</strong> 화면을 사용하세요.</li><li>즐겨찾기의 <strong>기출 오답 저장</strong>을 누릅니다. 기출콕에서는 먼저 <strong>정답 보기</strong>로 정답을 확인하세요.</li><li>문제에 생긴 <strong>내 오답노트에 저장</strong>을 누르면 이 사이트가 열리고 과목별로 저장됩니다. <strong>지금 다시 풀기</strong> 또는 나중에 오답노트에서 복습하세요.</li></ol>
    <p class="helper">기출콕 2020~2026년 21개 회차와 CBT의 2020년 이후 정보처리기사를 지원해요. 문제·보기·정답·코드·그림을 저장하며, 원문 해설은 기출 사이트에서 확인할 수 있어요. 저장 버튼이 사라지면 즐겨찾기를 다시 눌러 주세요.</p>
    <p id="bookmark-hint" class="status" role="status"></p>
    <div class="row question-area"><button type="button" class="btn" data-go="library">기출 자료 열기</button><button type="button" class="btn" data-go="review">저장한 문제 보기</button></div>
  </section>`;
  const bookmark = $("cbt-bookmark");
  bookmark.href = "javascript:" + encodeURIComponent(studyBookmarkletCode(location.origin));
  bookmark.addEventListener("click", (event) => {
    event.preventDefault();
    $("bookmark-hint").textContent = "이 버튼을 위쪽 즐겨찾기 모음으로 끌어 놓은 뒤, 기출콕 또는 CBT 문제 화면에서 즐겨찾기를 눌러 주세요.";
  });
}
