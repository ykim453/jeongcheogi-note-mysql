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


function readCbtQuestion(box, pageUrl) {
  const doc=box.ownerDocument,url=new URL(pageUrl);
  if (!["comcbt.com","www.comcbt.com"].includes(url.hostname)) throw new Error("CBT 문제 화면에서 사용할 수 있어요.");
  const heading=doc.querySelector("h1")?.textContent || doc.title;
  const year=Number(heading.match(/(20\d{2})년/)?.[1]);
  if (!heading.includes("정보처리기사") || year<2020 || !year) throw new Error("2020년 이후 정보처리기사 문제에서 사용할 수 있어요.");
  const text=el=>(el?.innerText || el?.textContent || "").trim();
  const images=el=>[...el.querySelectorAll("img")].map(img=>img.currentSrc||img.src).filter(src=>{
    try {const u=new URL(src);return u.origin==="https://img.comcbt.com" && !u.username && !u.password && u.pathname.startsWith("/cbt/data/");}catch{return false;}
  });
  const tables=[...box.children].filter(el=>el.tagName==="TABLE");
  const row=tables[0]?.rows[0],number=Number(text(row?.cells[0]).match(/^\d+/)?.[0]);
  const choices=tables.slice(1,5).map(table=>table.rows[0]?.cells[1]);
  const answerElement=box.querySelector('[id^="jungdabcolor"]');
  const rawAnswer=Number(text(answerElement));
  const original=box.querySelector('a[href*="/cbt/problem/"]')?.href || pageUrl;
  const source=new URL(original);
  const examId=source.pathname.match(/^\/cbt\/(?:page|exam|problem)\/(\d{1,10})(?:\/|$)/)?.[1];
  if (!["comcbt.com","www.comcbt.com"].includes(source.hostname) || !examId || !number || number>100 || !row?.cells[1] || choices.length!==4 || choices.some(c=>!c) || !Number.isInteger(rawAnswer) || rawAnswer<1 || rawAnswer>4) throw new Error("문제와 선택지 4개를 확인하지 못했어요.");
  const visible=answerElement.getClientRects().length && getComputedStyle(answerElement).visibility!=="hidden" && getComputedStyle(answerElement).visibility!=="collapse";
  const stemImages=images(tables[0]);
  for(const el of [...box.children]) {
    if(el===tables[1])break;
    if(el.tagName==="IMG" && /^https:\/\/img\.comcbt\.com\/cbt\/data\//.test(el.src))stemImages.push(el.src);
  }
  return {provider:"comcbt",examId,title:heading.slice(0,250),number,subject:Math.floor((number-1)/20),stem:text(row.cells[1]),images:stemImages,options:choices.map(text),optionImages:choices.map(images),answer:visible?rawAnswer:null,sourceUrl:`https://www.comcbt.com/cbt/problem/${examId}/${number}/`};
}
