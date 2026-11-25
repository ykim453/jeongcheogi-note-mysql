// File conversion is a draft until the user checks and saves the extracted questions.
let importDraft = null;
let importController = null;
let sourceObjectUrl = null;
const documentDb = () => new Promise((resolve,reject)=>{
  const opening = indexedDB.open("jeongcheogi-documents",1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("files");
  opening.onerror = () => reject(new Error("원본을 브라우저에 저장하지 못했어요. 저장 공간을 확인해 주세요."));
  opening.onsuccess = () => resolve(opening.result);
});
async function localDocument(id, value, ownerKey = storageKey) {
  const key = ownerKey === guestStorageKey ? id : `${ownerKey}:${id}`;
  const db = await documentDb();
  return new Promise((resolve,reject)=>{
    const transaction = db.transaction("files",value ? "readwrite" : "readonly");
    const store = transaction.objectStore("files");
    const operation = value ? store.put(value,key) : store.get(key);
    transaction.oncomplete = () => { db.close(); resolve(operation.result); };
    transaction.onerror = transaction.onabort = () => { db.close(); reject(new Error("원본을 브라우저에서 불러오거나 저장하지 못했어요.")); };
  });
}
async function storedDocument(id,value) {
  const ownerKey=storageKey;
  if(value && storageKey !== guestStorageKey) await accountDocuments(id,value);
  let file = await localDocument(id,value,ownerKey);
  if(!value && !file && storageKey !== guestStorageKey) {
    file=await accountDocuments(id);
    if(file) await localDocument(id,file,ownerKey);
  }
  if(ownerKey !== storageKey)throw new Error("계정이 변경됐어요. 다시 시도해 주세요.");
  return file;
}

function openImportDialog() {
  importController?.abort();
  importController = null;
  importDraft = null;
  $("bank-file").value = "";
  $("bank-file").disabled = false;
  $("import-error").textContent = "";
  $("import-upload").hidden = false;
  $("import-review").hidden = true;
  $("import-review").reset();
  $("import-questions").replaceChildren();
  $("pdf-pages").hidden = $("pdf-help").hidden = true;
  $("load-bank").disabled = false;
  $("load-bank").textContent = "문제로 변환";
  importDialog.showModal();
}
importDialog.addEventListener("close",()=>{importController?.abort(); importController=null;});
$("import-reselect").addEventListener("click",()=>{importDialog.close();openImportDialog();});
$("bank-file").addEventListener("change",()=>{
  const file = $("bank-file").files[0];
  const pdf = /\.pdf$/i.test(file?.name || "") || file?.type === "application/pdf";
  $("pdf-pages").hidden = $("pdf-help").hidden = !pdf;
  $("load-bank").textContent = "문제로 변환";
  $("import-error").textContent = "";
});

const readFileBase64 = (file) => new Promise((resolve,reject)=>{
  const reader = new FileReader();
  reader.onload = ()=>resolve(String(reader.result).split(",")[1]);
  reader.onerror = ()=>reject(new Error("파일을 읽지 못했어요. 다시 선택해 주세요."));
  reader.readAsDataURL(file);
});

$("load-bank").addEventListener("click",async()=>{
  const file = $("bank-file").files[0];
  if (!file || !file.size || file.size > 8_000_000) {
    $("import-error").textContent = "8MB 이하의 사진·PDF 파일을 선택해 주세요.";
    return;
  }
  const mimeType = ({pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp"})[file.name.split(".").pop().toLowerCase()];
  if (!mimeType) { $("import-error").textContent="PNG, JPG, WEBP, PDF 파일을 선택해 주세요."; return; }
  const startPage = mimeType === "application/pdf" ? Number($("pdf-start").value) : 1;
  const endPage = mimeType === "application/pdf" ? Number($("pdf-end").value) : 1;
  if (![startPage,endPage].every(Number.isInteger) || startPage < 1 || endPage < startPage || endPage > 1000 || endPage-startPage >= 5) {
    $("import-error").textContent="PDF는 시작 페이지부터 최대 5페이지씩 선택해 주세요."; return;
  }
  const controller = new AbortController();
  importController = controller;
  $("load-bank").disabled = $("bank-file").disabled = true;
  $("load-bank").textContent = "읽는 중…";
  $("import-error").textContent = "문제와 보기를 읽고 있어요. 최대 1분 정도 걸릴 수 있어요.";
  try {
    const encoded = await readFileBase64(file);
    if (controller.signal.aborted) return;
    const response = await fetch("/api/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mimeType,data:encoded,startPage,endPage}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(65000)])});
    const result = await response.json().catch(()=>{throw new Error("서버 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.");});
    if (!response.ok) throw new Error(result.error || "파일을 변환하지 못했어요.");
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()))].map(v=>v.toString(16).padStart(2,"0")).join("").slice(0,24);
    const exam = `file-${hash}-${startPage}-${endPage}`;
    if (controller.signal.aborted || !importDialog.open) return;
    if (!Array.isArray(result.questions) || !result.questions.length) throw new Error("가져올 문제를 찾지 못했어요.");
    importDraft = {exam, questions:result.questions, file:new Blob([file],{type:mimeType}), filename:file.name, startPage,endPage};
    $("import-bank-title").value = (result.title || file.name.replace(/\.[^.]+$/," ").trim()).slice(0,100);
    $("import-summary").textContent = `${result.questions.length}문제를 찾았어요. ${mimeType === "application/pdf" ? `${startPage}~${endPage}페이지 범위예요. ` : ""}저장할 문제를 고르고 본문·보기·정답을 확인하세요.${result.notice ? ` ${result.notice}` : ""}`;
    $("import-original").hidden = false;
    $("import-confirm").checked = false;
    const usedNumbers = new Set();
    $("import-questions").innerHTML = result.questions.map((q,i)=>{
      let number = q.number;
      if (!Number.isInteger(number) || number < 1 || number > 300 || usedNumbers.has(number)) {
        number=1;while(usedNumbers.has(number))number++;
      }
      usedNumbers.add(number);
      const warning = [q.warning,q.needsVisual ? "그림·도표는 원본 확인 버튼으로 함께 확인하세요." : "",!q.answer ? "파일에서 정답을 확인하지 못했어요. 정답 번호를 선택해 주세요." : ""].filter(Boolean).join(" ");
      return `<article class="import-item" data-import-item="${i}"><label class="row"><input type="checkbox" class="include-import" checked> ${i+1}번째 문제 저장${q.page ? ` · 원본 ${q.page}페이지` : ""}</label>${warning ? `<p class="import-warning">${escape(warning)}</p>` : ""}<fieldset class="fields">
      <div class="two"><label>문항 번호<input class="input" name="number" type="number" min="1" max="300" required value="${number}"></label><label>과목<select class="input" name="subject" required><option value="">과목 선택</option>${subjects.map(s=>`<option ${s===q.subject ? "selected" : ""}>${escape(s)}</option>`).join("")}</select></label></div>
      <label>문제 본문<textarea class="input" name="stem" rows="4" maxlength="3500" required>${escape(q.stem)}</textarea></label>
      ${q.options.map((v,j)=>`<label>${j+1}번 보기<textarea class="input" name="choice${j}" rows="2" maxlength="1500" required>${escape(v)}</textarea></label>`).join("")}
      <label>정답 번호<select class="input" name="answer" required><option value="">정답 선택 필요</option>${[1,2,3,4].map(v=>`<option value="${v}" ${v===q.answer ? "selected" : ""}>${v}번</option>`).join("")}</select></label>
      <label>해설 <span class="dim small">선택</span><textarea class="input" name="explanation" rows="2" maxlength="4000">${escape(q.explanation)}</textarea></label></fieldset></article>`;
    }).join("");
    $("import-questions").querySelectorAll(".include-import").forEach(box=>box.addEventListener("change",()=>{
      box.closest("article").querySelector("fieldset").disabled=!box.checked;
      $("import-confirm").checked=false;
    }));
    $("import-upload").hidden=true;
    $("import-review").hidden=false;
    $("import-error").textContent="";
    $("import-bank-title").focus();
    importDialog.scrollTop=0;
  } catch(error) {
    if (!controller.signal.aborted) $("import-error").textContent=error.name === "TimeoutError" ? "변환 시간이 길어지고 있어요. 더 적은 페이지로 다시 시도해 주세요." : error.message;
  } finally {
    if (importController===controller) {
      importController=null;
      $("load-bank").disabled=$("bank-file").disabled=false;
      $("load-bank").textContent="문제로 변환";
    }
  }
});

$("import-review").addEventListener("submit",async(event)=>{
  event.preventDefault();
  if (!importDraft || !$("import-confirm").checked) return;
  const draft = importDraft;
  $("save-import").disabled=true;
  try {
    const chosen=[...$("import-questions").querySelectorAll("[data-import-item]")].filter(item=>item.querySelector(".include-import").checked);
    if (!chosen.length) throw new Error("저장할 문제를 하나 이상 선택해 주세요.");
    const bank=parseBank({exam:draft.exam,title:$("import-bank-title").value.trim(),questions:chosen.map(item=>{
      const value=name=>item.querySelector(`[name="${name}"]`).value;
      return {number:Number(value("number")),subject:value("subject"),stem:value("stem"),options:[0,1,2,3].map(j=>value(`choice${j}`)),answer:Number(value("answer")),explanation:value("explanation")};
    })});
    if (draft.file) {
      await storedDocument(draft.exam,{blob:draft.file,name:draft.filename});
      bank.forEach((q,i)=>{
        const original=draft.questions[Number(chosen[i].dataset.importItem)];
        q.documentId=draft.exam; q.documentName=draft.filename; q.sourcePage=original.page; q.needsVisual=!!original.needsVisual;
      });
    }
    refreshStoredData();
    const previous=data;
    data={...data,bank:{...data.bank},records:{...data.records}};
    for (const q of bank) {
      data.bank[q.id]=q;
      data.records[q.id]={...recordFor(q.id),review:"pending",removedAt:null,updatedAt:Date.now()};
    }
    if (!persist()) {data=previous;throw new Error("저장 공간이 부족해요. 확인한 내용은 이 창에 남아 있으니 공간을 확보한 뒤 다시 저장해 주세요.");}
    importDialog.close();
    importDraft=null;
    view="practice";
    history.pushState(null,"","#practice");
    startSession(bank.map(q=>q.id),bank[0].title);
    announce(`${bank.length}문제를 저장했어요. 오답노트의 복습 대기에서도 다시 풀 수 있어요.`);
  } catch(error) { $("import-error").textContent=error.message; }
  finally {$("save-import").disabled=false;}
});

function showSourceFile(file,page=1) {
  if (sourceObjectUrl) URL.revokeObjectURL(sourceObjectUrl);
  sourceObjectUrl=URL.createObjectURL(file.blob);
  $("source-info").textContent=`${file.name}${file.blob.type === "application/pdf" ? ` · ${page}페이지` : ""}`;
  $("source-preview").replaceChildren();
  if (file.blob.type === "application/pdf") {
    const description=document.createElement("p");
    description.className="dim";
    description.textContent="PDF 원본을 새 탭에서 확인하세요. 열리지 않으면 원본을 다운로드해 주세요.";
    const open=document.createElement("a");
    open.className="btn primary question-area";
    open.href=`${sourceObjectUrl}#page=${page}`;
    open.target="_blank";
    open.rel="noopener";
    open.textContent="PDF 원본 열기";
    $("source-preview").append(description,open);
  } else {
    const preview=document.createElement("img");
    preview.src=sourceObjectUrl;
    preview.alt="가져온 문제 사진 원본";
    $("source-preview").append(preview);
  }
  $("source-download").href=sourceObjectUrl;
  $("source-download").download=file.name;
  $("source-dialog").showModal();
}
$("import-original").addEventListener("click",()=>{if(importDraft?.file)showSourceFile({blob:importDraft.file,name:importDraft.filename},importDraft.startPage);});
$("close-source").addEventListener("click",()=>$("source-dialog").close());
$("source-dialog").addEventListener("close",()=>{
  $("source-preview").replaceChildren();
  $("source-download").removeAttribute("href");
  if(sourceObjectUrl)URL.revokeObjectURL(sourceObjectUrl);
  sourceObjectUrl=null;
});
document.addEventListener("click",async(event)=>{
  if (!event.target.closest("#view-upload")) return;
  const q=session && findQuestion(session.ids[session.index]);
  if(!q?.documentId)return;
  try {
    const file=await storedDocument(q.documentId);
    if (!file?.blob) throw new Error("이 브라우저에 원본이 없어요. 같은 파일을 다시 가져와 주세요.");
    showSourceFile(file,q.sourcePage);
  } catch(error) {announce(error.message); const message=$("source-info");message.textContent=error.message;$("source-preview").replaceChildren();$("source-download").removeAttribute("href");$("source-dialog").showModal();}
});
