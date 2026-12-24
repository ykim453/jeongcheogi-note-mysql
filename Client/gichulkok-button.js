// Self-contained: this function is included in the user-installed bookmarklet.
function readGichulkokQuestion(article, pageUrl) {
  const url = new URL(pageUrl);
  const route = url.pathname.match(/^\/jeongbo-cheori-gisa\/(202[0-6]-[1-4])(?:\/(?:study|exam|\d+))?\/?$/);
  if (!route || !["gichulkok.com","www.gichulkok.com"].includes(url.hostname)) throw new Error("정보처리기사 2020~2026년 회차에서 사용할 수 있어요.");
  const heading = article.querySelector('h2[id^="q-"][id$="-stem"]');
  const number = Number(heading?.id.match(/^q-(\d+)-stem$/)?.[1]);
  const choices = article.querySelector('ol[aria-label="보기"]');
  if (!heading || !choices || !number || number > 100) throw new Error("문제 내용을 확인하지 못했어요.");
  const readable = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 && node.nodeType !== 11) return "";
    if (node.nodeType === 1 && (node.getAttribute("aria-hidden") === "true" || ["SCRIPT","STYLE","SVG","FIGCAPTION"].includes(node.tagName))) return "";
    if (node.tagName === "BR") return "\n";
    if (node.tagName === "CODE" && node.children.length) {
      return [...node.children].filter((child)=>child.getAttribute("aria-hidden") !== "true").map((line)=>{
        const indent = line.style.paddingLeft.endsWith("ch") ? Math.max(0,parseFloat(line.style.paddingLeft)-2) : 0;
        return " ".repeat(Math.min(40,indent)) + line.textContent;
      }).join("\n");
    }
    const value = [...node.childNodes].map(readable).join("");
    if (["TD","TH"].includes(node.tagName)) return value + "\t";
    return ["DIV","P","PRE","FIGURE","TABLE","TR","UL","LI"].includes(node.tagName) ? value + "\n" : value;
  };
  const text = (node) => readable(node).replace(/\n[ \t]*\n[ \t]*\n/g,"\n\n").trim();
  const imageData = (node) => [...node.querySelectorAll("img")].map((img)=>({src:img.currentSrc || img.src,alt:img.alt || "문제 그림"})).filter(({src})=>{
    try { const imageUrl = new URL(src); return imageUrl.origin === "https://img.gichulkok.com" && imageUrl.pathname.startsWith("/img/jeongbo-cheori-gisa/"); }
    catch { return false; }
  });
  const entries = [...choices.children].map((li)=>{
    const button = [...li.children].find((node)=>node.tagName === "BUTTON" && node.querySelector(".q-text"));
    const content = button?.querySelector(".q-text");
    return {button,content};
  });
  if (entries.length !== 4 || entries.some(({content})=>!content)) throw new Error("선택지 4개를 확인하지 못했어요.");
  const correct = entries.map(({button},i)=>/,\s*정답\s*$/.test(button.getAttribute("aria-label") || "") ? i+1 : 0).filter(Boolean);
  if (correct.length > 1) throw new Error("복수 정답 문항은 아직 자동 저장을 지원하지 않아요.");
  // Read only question material before the choices, excluding explanations.
  const range = article.ownerDocument.createRange();
  range.setStartAfter(heading);
  range.setEndBefore(choices);
  const supplement = range.cloneContents();
  const pictures = imageData(supplement);
  const optionPictures = entries.map(({content})=>imageData(content));
  const [year,round] = route[1].split("-");
  return {provider:"gichulkok", examId:route[1], title:`${year}년 ${round}회`, number, subject:Math.floor((number-1)/20),
    stem:[text(heading),text(supplement)].filter(Boolean).join("\n\n"),
    images:pictures.map(({src})=>src), imageAlts:pictures.map(({alt})=>alt),
    options:entries.map(({content})=>text(content)), optionImages:optionPictures.map((list)=>list.map(({src})=>src)),
    optionImageAlts:optionPictures.map((list)=>list.map(({alt})=>alt)), answer:correct[0] || null,
    sourceUrl:`https://gichulkok.com/jeongbo-cheori-gisa/${route[1]}/${number}`};
}

function attachGichulkokSaveButtons(destination, readQuestion) {
  if (!/^https?:\/\//.test(destination)) return;
  const stateKey = "__jeongcheogiKokCapture";
  window[stateKey]?.disconnect();
  const decorate = () => {
    for (const article of document.querySelectorAll('article[aria-labelledby^="q-"]')) {
      const heading = article.querySelector('h2[id^="q-"][id$="-stem"]');
      if (!heading || !heading.getClientRects().length) continue;
      let toolbar = article.querySelector(".jeongcheogi-kok-save");
      if (!toolbar) {
        toolbar = document.createElement("div");
        toolbar.className = "jeongcheogi-kok-save";
        toolbar.style.cssText = "margin:12px 0;padding:12px;border:1px solid #9ebce6;border-radius:10px;background:#eff5ff;color:#163960;font:14px/1.5 sans-serif;";
        const button = document.createElement("button");
        button.type = "button";
        button.style.cssText = "padding:10px 16px;border:0;border-radius:8px;background:#174ea5;color:white;font:700 16px/1.5 sans-serif;cursor:pointer;";
        const status = document.createElement("p");
        status.setAttribute("role","status");
        status.style.cssText = "margin:7px 0 0;";
        toolbar.append(button,status);
        // Keep the toolbar outside the question supplement range.
        heading.insertAdjacentElement("beforebegin",toolbar);
        button.addEventListener("click",()=>{
          try {
            const question = readQuestion(article,location.href);
            if (!question.answer) {status.textContent = "먼저 기출콕의 정답을 확인해 주세요. 확인 후 이 버튼으로 저장할 수 있어요.";return;}
            const payload = encodeURIComponent(JSON.stringify({...question, openReview:true}));
            if (payload.length > 100000) throw new Error("문제 내용이 너무 길어 저장하지 못했어요.");
            window.open(destination + "/#capture=" + payload,"_blank","noopener,noreferrer");
            status.textContent = "새 탭에서 복습하세요. 탭이 열리지 않으면 팝업을 허용해 주세요.";
          } catch (error) {status.textContent = error.message;}
        });
      }
      const button = toolbar.querySelector("button");
      try {
        const question = readQuestion(article,location.href);
        const label = question.answer ? "내 오답노트에 저장" : "정답 확인 후 오답노트에 저장";
        if (button.textContent !== label) button.textContent = label;
      } catch (error) {
        if (button.textContent !== "문제 확인 필요") button.textContent = "문제 확인 필요";
        const status = toolbar.querySelector("p");
        if (status.textContent !== error.message) status.textContent = error.message;
      }
    }
  };
  let scheduled = false;
  const observer = new MutationObserver(()=>{
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(()=>{scheduled=false;decorate();});
  });
  window[stateKey] = observer;
  decorate();
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["aria-label"]});
  if (!document.querySelector(".jeongcheogi-kok-save")) alert("기출콕에서 ‘학습 모드’ 또는 개별 문제를 연 뒤 즐겨찾기를 다시 눌러 주세요.");
}

function studyBookmarkletCode(destination) {
  return `(()=>{const destination=${JSON.stringify(destination)};if(["gichulkok.com","www.gichulkok.com"].includes(location.hostname)){(${attachGichulkokSaveButtons.toString()})(destination,${readGichulkokQuestion.toString()});}else{(${attachCbtSaveButtons.toString()})(destination);}})();void 0;`;
}
