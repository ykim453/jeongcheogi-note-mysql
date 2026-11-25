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
    <span class="kicker">기출콕 · 전자문제집 CBT</span><h2 class="question-area">기출 저장 확장프로그램</h2>
    <p>한 번 설치하면 문제 제목 위에 <strong>오답노트에 저장</strong> 버튼이 자동으로 나타나요.</p>
    <div class="row question-area"><a class="btn primary" href="/extension.zip" download="jeongcheogi-extension.zip">확장프로그램 다운로드</a></div>
    <ol class="connection-steps"><li>다운로드한 ZIP의 압축을 풀고 폴더를 보관하세요.</li><li>Edge 주소창에 <strong>edge://extensions</strong>를 입력하세요. Chrome은 <strong>chrome://extensions</strong>입니다.</li><li><strong>개발자 모드</strong>를 켜고 <strong>압축 풀린 파일 로드</strong>에서 manifest.json이 있는 폴더를 선택하세요.</li><li>기출 문제 화면을 새로고침하세요. 이후에는 페이지에 들어갈 때마다 버튼이 자동으로 나타나요.</li></ol>
    <p class="helper">기출콕은 학습 모드·개별 문제, CBT는 문제와 답 보기에서 정답을 확인한 뒤 저장하세요. 저장할 사이트는 브라우저 확장프로그램 메뉴에서 선택할 수 있어요. 같은 확장프로그램은 하나만 설치하면 됩니다.</p>
    <p class="small dim question-area">PC Edge·Chrome용 로컬 설치본입니다. 설치 폴더를 지우거나 옮기면 동작하지 않아요.</p>
    <div class="row question-area"><button type="button" class="btn" data-go="library">기출 자료 열기</button><button type="button" class="btn" data-go="review">저장한 문제 보기</button></div>
  </section>`;
}
