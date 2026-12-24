function attachCbtSaveButtons(destination) {
  if (location.hostname !== "www.comcbt.com" && location.hostname !== "comcbt.com") {
    alert("전자문제집 CBT의 정보처리기사 문제 화면에서 이 버튼을 눌러 주세요.");
    return;
  }
  const heading = document.querySelector("h1")?.textContent || document.title;
  const year = Number(heading.match(/(20\d{2})년/)?.[1]);
  if (!heading.includes("정보처리기사") || year < 2020 || !year) {
    alert("2020년 이후 정보처리기사 필기 기출 화면에서 사용할 수 있어요.");
    return;
  }
  const answers = [...document.querySelectorAll('[id^="jungdabcolor"]')];
  if (!answers.length) {
    alert("문제와 답 보기 화면에서 다시 눌러 주세요.");
    return;
  }
  const text = (element) => (element?.innerText || element?.textContent || "").trim();
  const images = (element) => [...element.querySelectorAll("img")].map((image) => image.src).filter((src) => /^https:\/\/img\.comcbt\.com\/cbt\/data\//.test(src));
  let added = 0;
  for (const answerElement of answers) {
    const box = answerElement.closest("td");
    if (!box || box.querySelector(".jeongcheogi-save")) continue;
    const tables = [...box.children].filter((element) => element.tagName === "TABLE");
    const questionRow = tables[0]?.rows[0];
    const number = Number(text(questionRow?.cells[0]).match(/^\d+/)?.[0]);
    const choices = tables.slice(1, 5).map((table) => table.rows[0]?.cells[1]);
    const original = box.querySelector('a[href*="/cbt/problem/"]')?.href || location.href;
    const examId = original.match(/\/cbt\/(?:page|exam|problem)\/(\d+)\//)?.[1];
    if (!number || number > 100 || !examId || !questionRow?.cells[1] || choices.length !== 4 || choices.some((choice) => !choice)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "jeongcheogi-save";
    button.textContent = "내 오답노트에 저장";
    button.style.cssText = "display:block;margin:6px 0 12px;padding:8px 14px;border:0;border-radius:8px;background:#174ea5;color:white;font:700 15px/1.5 sans-serif;cursor:pointer;";
    button.addEventListener("click", () => {
      const answer = Number(text(answerElement));
      if (!Number.isInteger(answer) || answer < 1 || answer > 4 ||
          !answerElement.getClientRects().length || getComputedStyle(answerElement).visibility !== "visible") {
        alert("CBT에서 정답보기를 누른 뒤 다시 저장해 주세요.");
        return;
      }
      const stemImages = images(tables[0]);
      for (const element of [...box.children]) {
        if (element === tables[1]) break;
        if (element.tagName === "IMG" && /^https:\/\/img\.comcbt\.com\/cbt\/data\//.test(element.src)) stemImages.push(element.src);
      }
      const question = {
        provider:"comcbt", openReview:true, examId, title:heading.trim().slice(0,250), number, subject:Math.floor((number-1)/20),
        stem:text(questionRow.cells[1]), images:stemImages,
        options:choices.map(text), optionImages:choices.map(images), answer,
        sourceUrl:`https://www.comcbt.com/cbt/problem/${examId}/${number}/`,
      };
      const payload = encodeURIComponent(JSON.stringify(question));
      if (payload.length > 100000) { alert("문제 내용이 너무 길어 저장하지 못했어요."); return; }
      const next = destination + "/#capture=" + payload;
      window.open(next, "_blank", "noopener,noreferrer");
      button.textContent = "다시 저장하고 복습하기";
    });
    tables[0].insertAdjacentElement("beforebegin", button);
    added++;
  }
  if (!added && !document.querySelector(".jeongcheogi-save")) alert("이 화면에서 저장할 수 있는 문제를 찾지 못했어요.");
}
