// An explicit, reversible reset for the current browser/account only.
const resetDialog = $("reset-dialog");
const purgeButton = document.createElement('button');
purgeButton.id = 'purge-browser-artifacts';
purgeButton.type = 'button';
purgeButton.className = 'btn danger';
purgeButton.textContent = '복원 백업·첨부 원본 영구 삭제';
const purgeDescription = document.createElement('p');
purgeDescription.className = 'dim small question-area';
purgeDescription.textContent = '이 주소의 브라우저에 남은 복원 백업, 첨부 원본, 모의고사 캐시를 지워요. 삭제 후 복원할 수 없어요.';
resetDialog.insertBefore(purgeDescription, $('reset-message'));
resetDialog.insertBefore(purgeButton, $('reset-message'));
purgeButton.addEventListener('click', async () => {
  if (storageKey !== guestStorageKey) return;
  purgeButton.disabled = true;
  $('reset-notebook').disabled = $('restore-notebook').disabled = true;
  try {
    await purgeBrowserArtifacts();
    renderReset();
    $('reset-message').textContent = '복원 백업·첨부 원본·모의고사 캐시를 영구 삭제했어요.';
  } catch (error) {
    $('reset-message').textContent = error.message || '삭제 결과를 확인하지 못했어요. 다시 시도해 주세요.';
  } finally {
    purgeButton.disabled = false;
    $('reset-notebook').disabled = $('restore-notebook').disabled = false;
  }
});
function renderReset() {
  $("reset-scope").textContent = "이 브라우저의 저장 문제·메모·복습 기록을 초기화해요.";
  $("restore-notebook").hidden = !localStorage.getItem(`${storageKey}:reset-backup`);
}
$("open-reset").addEventListener("click",()=>{renderReset();$("reset-message").textContent="";resetDialog.showModal();});
$("close-reset").addEventListener("click",()=>resetDialog.close());
$("reset-notebook").addEventListener("click",async()=>{
  $("reset-notebook").disabled=true;
  const ownerKey=storageKey;
  try {
    refreshStoredData();
    if(Object.keys(data.bank).length || Object.keys(data.records).length || Object.keys(data.studyHistory || {}).length) localStorage.setItem(`${ownerKey}:reset-backup`,JSON.stringify(data));
    if(storageKey !== ownerKey)throw new Error("저장 상태가 변경됐어요. 다시 시도해 주세요.");
    data={bank:{},records:{},studyHistory:{}};
    if(!persist(false))throw new Error("초기화 내용을 저장하지 못했어요.");
    session=null;recentDeletion=null;drafts.clear();chats.clear();
    subjectFilter="all";reviewFilter="pending";navigate("review");
    renderReset();$("reset-message").textContent="초기화했어요. 필요하면 이 창의 ‘초기화 취소’로 복원할 수 있어요.";
  } catch(error){$("reset-message").textContent=error.message || "초기화하지 못했어요. 다시 시도해 주세요.";}
  finally {$("reset-notebook").disabled=false;}
});
$("restore-notebook").addEventListener("click",async()=>{
  $("restore-notebook").disabled=true;
  try {
    const backup=JSON.parse(localStorage.getItem(`${storageKey}:reset-backup`) || "null");
    if(!backup?.bank || !backup?.records)throw new Error("복원할 기록이 없어요.");
    refreshStoredData();
    const mergedHistory={...backup.studyHistory};
    for(const [day,kinds] of Object.entries(data.studyHistory || {})) {
      mergedHistory[day]={...mergedHistory[day]};
      for(const [kind,entries] of Object.entries(kinds))mergedHistory[day][kind]={...mergedHistory[day][kind],...entries};
    }
    data={bank:{...backup.bank,...data.bank},records:{...backup.records,...data.records},studyHistory:mergedHistory};
    if(!persist())throw new Error("복원 내용을 저장하지 못했어요.");
    navigate("review");$("reset-message").textContent="초기화 전 기록을 복원했어요.";
  } catch(error){$("reset-message").textContent=error.message || "복원하지 못했어요.";}
  finally {$("restore-notebook").disabled=false;}
});
