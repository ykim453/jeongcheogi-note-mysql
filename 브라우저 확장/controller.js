// Runs in the extension's isolated world. Only DOM question material is read.
function startNotebookButtons({doc = document, pageUrl = () => location.href, settings, open = url => window.open(url,"_blank","noopener,noreferrer")}) {
  let current = notebookSettings(settings), scheduled = false, stopped = false;
  const mounted = new Map();
  const observer = new MutationObserver(schedule);
  function schedule() {
    if (scheduled || stopped) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; if (!stopped) decorate(); });
  }
  function mount(root, anchor, before, reader) {
    if (mounted.has(root)) return;
    // Do not duplicate another installed copy of this extension.
    if (root.querySelector('[data-jeongcheogi-extension]')) return;
    const host = doc.createElement("div");
    host.setAttribute("data-jeongcheogi-extension", "1");
    host.style.cssText = "display:block;width:100%;margin:12px 0;clear:both";
    const shadow = host.attachShadow({mode:"open"});
    shadow.innerHTML = `<style>
      :host{color-scheme:light}*{box-sizing:border-box}.bar{font:14px/1.5 system-ui,sans-serif;background:#edf4ff;border:1px solid #c2d5f0;border-radius:12px;padding:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:#263d56}
      button{border:0;border-radius:8px;padding:10px 14px;font:700 15px/1.4 system-ui,sans-serif;cursor:pointer;background:#194fa8;color:#fff;min-height:40px}button:hover{background:#123f8c}button:focus-visible{outline:3px solid #4686ed;outline-offset:3px}button:disabled{background:#526b8e;cursor:default}.info{min-width:120px;flex:1}p{margin:0}small{display:block;font-size:12px;color:#536680;margin-top:3px}.status:empty{display:none}.status{flex-basis:100%;font-size:13px}a{color:#194fa8;text-underline-offset:3px}
    </style><div class="bar"><button type="button">오답노트에 저장</button><div class="info"><p>정처기 오답노트</p><small></small></div><p class="status" role="status" aria-live="polite"></p></div>`;
    const button = shadow.querySelector("button"), status = shadow.querySelector(".status"), target = shadow.querySelector("small");
    const item = {host,button,status,target,reader};
    button.addEventListener("click", event => {
      event.stopPropagation();
      if (!current.enabled) return;
      try {
        // Re-read on every click: SPA routes and answers can change in place.
        const question = reader();
        if (!question.answer) throw new Error("기출 사이트에서 정답을 확인한 뒤 저장해 주세요.");
        if (!question.stem?.trim() || question.options?.length !== 4 || question.options.some((s,i)=>!s.trim() && !question.optionImages?.[i]?.length)) throw new Error("문제와 선택지를 모두 확인한 뒤 저장해 주세요.");
        const payload = encodeURIComponent(JSON.stringify(question));
        if (payload.length > 100000) throw new Error("문제 내용이 너무 길어 저장할 수 없어요.");
        open(`${current.destination}/#capture=${payload}`);
        status.textContent = "열린 오답노트에서 ‘저장 완료’를 확인하세요. 창이 열리지 않으면 팝업 허용 후 다시 눌러 주세요.";
      } catch (error) { status.textContent = error.message || "문제 내용을 확인하지 못했어요."; }
    });
    anchor.insertAdjacentElement(before ? "beforebegin" : "afterend",host);
    mounted.set(root,item);
  }
  function decorate() {
    observer.disconnect();
    try {
      const url = new URL(pageUrl());
      const kok = ["gichulkok.com","www.gichulkok.com"].includes(url.hostname) && /^\/jeongbo-cheori-gisa\/202[0-6]-[1-4](?:\/(?:study|exam|\d+))?\/?$/.test(url.pathname);
      const cbt = ["comcbt.com","www.comcbt.com"].includes(url.hostname) && url.pathname.startsWith("/cbt/") && /정보처리기사/.test(doc.querySelector("h1")?.textContent || doc.title);
      for (const [root,item] of mounted) {
        if (!root.isConnected || !item.host.isConnected || !current.enabled || !(kok || cbt)) {item.host.remove();mounted.delete(root);}
      }
      if (!current.enabled) return;
      if (kok) {
        for (const article of doc.querySelectorAll('article[aria-labelledby^="q-"]')) {
          const heading = article.querySelector('h2[id^="q-"][id$="-stem"]');
          if (heading) mount(article,heading,true,()=>readGichulkokQuestion(article,pageUrl()));
        }
      } else if (cbt) {
        for (const answer of doc.querySelectorAll('[id^="jungdabcolor"]')) {
          const root = answer.closest("td");
          const table = root && [...root.children].find(el=>el.tagName === "TABLE");
          if (table) mount(root,table,true,()=>readCbtQuestion(root,pageUrl()));
        }
      }
      for (const item of mounted.values()) {
        item.target.textContent = NOTEBOOK_SITES[current.destination];
        try {
          const q = item.reader();
          item.button.disabled = !q.answer;
          item.button.textContent = q.answer ? "오답노트에 저장" : "정답 확인 후 저장";
          if (item.error) {item.status.textContent="";item.error=false;}
        } catch (error) {
          item.button.disabled=true;item.button.textContent="문제 확인 필요";
          item.status.textContent=error.message;item.error=true;
        }
      }
    } finally {
      if (!stopped) observer.observe(doc.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["aria-label","style","class","hidden","id"]});
    }
  }
  let lastUrl=pageUrl();
  const timer=setInterval(()=>{if(lastUrl!==pageUrl()){lastUrl=pageUrl();schedule();}},1000);
  decorate();
  return {
    update(value){current=notebookSettings(value);schedule();},
    stop(){stopped=true;clearInterval(timer);observer.disconnect();for(const item of mounted.values())item.host.remove();mounted.clear();}
  };
}
