// ASP.NET Core owns sessions; MySQL stores private account records and files.
// Each account has a separate local cache; guest records import on request.
const accountDialog = $("account-dialog");
let accountClient = null;
let accountUser = null;
let accountMode = "signin";
let accountGeneration = 0;
let cloudBase = emptyNotebook();
let cloudRevision = 0;
let cloudGeneration = null;
let syncTimer;
let syncJob = null;
let syncAgain = false;
let cloudStatus = "로그인 연결을 확인하고 있어요.";
let authReady = false;
let authSubmitting = false;
const syncMetaKey = () => `${storageKey}:cloud`;
const accountMessage = (message, error = false) => {
  $("account-message").textContent = message;
  $("account-message").classList.toggle("error",error);
};
function authError(error) {
  const code = error?.code;
  if (code === "invalid_credentials") return "아이디 또는 비밀번호를 확인해 주세요.";
  if (code === "user_already_exists") return "이미 사용 중인 아이디예요.";
  if (code === "over_request_rate_limit") return "요청이 많아요. 잠시 후 다시 시도해 주세요.";
  if (code === "invalid_account_id") return "아이디를 입력해 주세요.";
  if (code === "empty_password") return "비밀번호를 입력해 주세요.";
  return "요청을 완료하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.";
}
function renderAccount() {
  accountDialog.classList.toggle("is-signed-in", !!accountUser);
  $("open-account").textContent = accountUser ? "내 계정" : "로그인";
  $("account-title").textContent = accountUser ? "내 계정" : accountMode === "signup" ? "회원가입" : "로그인";
  $("account-signed-in").hidden = !accountUser;
  $("account-signed-out").hidden = !!accountUser;
  $("account-username-label").textContent = accountUser?.user_metadata?.username || "내 계정";
  const syncFailed = cloudStatus.startsWith("동기화 대기");
  $("account-sync-status").textContent = syncFailed ? "연결을 확인해 주세요." : cloudStatus === "동기화 완료" ? "자동 저장됨" : cloudStatus;
  $("account-sync").hidden = !accountUser || !syncFailed;
  $("auth-password").autocomplete = accountMode === "signin" ? "current-password" : "new-password";
  $("auth-confirm-field").hidden = accountMode !== "signup";
  $("auth-confirm").required = accountMode === "signup";
  $("auth-submit").textContent = accountMode === "signup" ? "회원가입" : "로그인";
  $("auth-submit").disabled = !authReady || !accountClient || authSubmitting;
  document.querySelectorAll("[data-auth-mode]").forEach(button=>button.setAttribute("aria-pressed",button.dataset.authMode === accountMode));
  $("auth-description").textContent = accountMode === "signup" ? "아이디와 비밀번호로 가입하세요." : "로그인하면 내 문제·메모·복습 기록을 다른 기기에서도 볼 수 있어요.";
  $("account-import-guest").hidden = !accountUser;
}
function saveSyncMeta() {
  localStorage.setItem(syncMetaKey(),JSON.stringify({base:cloudBase,revision:cloudRevision,generation:cloudGeneration}));
}
function refreshCloudView() {
  updateMetrics();
  if (session && (!findQuestion(session.ids[session.index]) || recordFor(session.ids[session.index]).removedAt)) navigate("review");
  else if (!session && !$("record-dialog").open && !$("import-dialog").open) render();
  renderAccount();
}
function scheduleSync() {
  if (!accountUser || !accountClient) return;
  cloudStatus = "저장 중…";
  renderAccount();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(()=>syncNotebook().catch(()=>{}),600);
}
async function syncNotebook() {
  clearTimeout(syncTimer);
  if (!accountClient || !accountUser) return;
  if (syncJob) { syncAgain = true; return syncJob; }
  const userId = accountUser.id;
  const generation = accountGeneration;
  const stillCurrent = () => generation === accountGeneration && accountUser?.id === userId;
  const run = async()=>{
    cloudStatus = "동기화 중…"; renderAccount();
    const row = await accountClient.getNotebook();
    if (!stillCurrent()) return;
    refreshStoredData();
    if (row) {
      data = applyCloudSnapshot(cloudBase,data,row,cloudGeneration);
      cloudBase = notebookSnapshot(row.payload); cloudRevision = row.revision; cloudGeneration = row.generation;
      if (!persist(false)) throw new Error("local_storage");
      saveSyncMeta();
    }
    // Retry CAS conflicts, merging server changes instead of overwriting them.
    for (let attempt=0; attempt<5; attempt++) {
      refreshStoredData();
      const outgoing = notebookSnapshot(data);
      if (sameValue(outgoing,cloudBase)) break;
      const result = await accountClient.saveNotebook(cloudRevision,cloudGeneration,outgoing);
      if (!stillCurrent()) return;
      refreshStoredData();
      data = result.saved ? mergeNotebooks(outgoing,data,result.payload) : applyCloudSnapshot(cloudBase,data,result,cloudGeneration);
      cloudBase = notebookSnapshot(result.payload); cloudRevision = result.revision; cloudGeneration = result.generation;
      if (!persist(false)) throw new Error("local_storage");
      saveSyncMeta();
      if (sameValue(data,cloudBase)) break;
      if (attempt === 4) throw new Error("conflict_retry");
    }
    if (!stillCurrent()) return;
    cloudStatus = "동기화 완료";
    refreshCloudView();
  };
  syncJob = run().catch(error=>{
    if (stillCurrent()) { cloudStatus = "동기화 대기 · 이 기기에 저장됨. 연결 후 다시 시도해 주세요."; renderAccount(); }
    throw error;
  }).finally(()=>{
    syncJob = null;
    if (syncAgain) {syncAgain=false;scheduleSync();}
  });
  return syncJob;
}
async function switchAccount(user) {
  if (accountUser?.id === user?.id) {accountUser=user;renderAccount();return;}
  accountGeneration++;
  clearTimeout(syncTimer);
  accountUser = user;
  storageKey = user ? `${guestStorageKey}:user:${user.id}` : guestStorageKey;
  data = emptyNotebook(); refreshStoredData();
  cloudBase=emptyNotebook();cloudRevision=0;cloudGeneration=null;
  try {
    const meta=JSON.parse(localStorage.getItem(syncMetaKey()) || "null");
    if(user && meta) {cloudBase=notebookSnapshot(meta.base);cloudRevision=meta.revision || 0;cloudGeneration=meta.generation || null;}
  } catch { /* The data cache is preserved if sync metadata needs rebuilding. */ }
  session=null; drafts.clear(); chats.clear(); recentDeletion=null;
  document.querySelectorAll("dialog[open]").forEach(dialog=>{if(dialog !== accountDialog)dialog.close();});
  subjectFilter="all";reviewFilter="pending";
  cloudStatus=user ? "동기화 중…" : "로그인하지 않은 기록은 이 브라우저에만 저장돼요.";
  navigate("review",false);renderAccount();
  if(user) await syncNotebook().catch(()=>{});
}
$("open-account").addEventListener("click",()=>{accountMessage(accountClient ? "" : "로그인 연결을 준비 중이에요. 아직 사용할 수 없어요.");renderAccount();accountDialog.showModal();});
$("close-account").addEventListener("click",()=>accountDialog.close());
accountDialog.addEventListener("close",()=>{$("auth-password").value="";$("auth-confirm").value="";});
document.querySelectorAll("[data-auth-mode]").forEach(button=>button.addEventListener("click",()=>{accountMode=button.dataset.authMode;accountMessage(accountClient ? "" : "로그인 연결을 준비 중이에요. 아직 사용할 수 없어요.");renderAccount();}));
$("auth-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!accountClient || authSubmitting)return;
  const username=$("auth-username").value;
  const password=$("auth-password").value;
  if(accountMode === "signup" && password !== $("auth-confirm").value) {accountMessage("비밀번호가 서로 달라요.",true);return;}
  const mode=accountMode;
  authSubmitting=true;$("auth-submit").disabled=true;accountMessage("처리 중…");
  try {
    await accountClient.authenticate(username,password,mode === "signup");
    $("auth-password").value="";$("auth-confirm").value="";
    accountMode="signin";accountMessage("");
  } catch(error) {accountMessage(authError(error),true);}
  finally {authSubmitting=false;renderAccount();}
});
$("account-sync").addEventListener("click",()=>{accountMessage("");syncNotebook().catch(()=>{});});
$("account-logout").addEventListener("click",async()=>{
  $("account-logout").disabled=true;
  try {
    await syncNotebook();
    await accountClient.signOut();
    accountMode="signin";await switchAccount(null);accountMessage("로그아웃했어요.");
  } catch {accountMessage("아직 동기화하지 못한 기록이 있어 로그아웃을 멈췄어요. 연결 후 다시 시도해 주세요.",true);}
  finally {$("account-logout").disabled=false;}
});
$("account-import-guest").addEventListener("click",async()=>{
  if(!accountUser)return;
  const owner=accountUser.id;
  $("account-import-guest").disabled=true;
  try {
    const guest=notebookSnapshot(JSON.parse(localStorage.getItem(guestStorageKey) || "null"));
    const ids=[...new Set(Object.values(guest.bank).map(q=>q.documentId).filter(Boolean))];
    for(const id of ids){
      const file=await localDocument(id,undefined,guestStorageKey);
      if(file?.blob)await accountDocuments(id,file);
    }
    if(accountUser?.id !== owner)throw new Error("account_changed");
    refreshStoredData();
    // Existing account entries take precedence over a first-time guest import.
    data=mergeNotebooks(emptyNotebook(),data,guest);
    if(!persist())throw new Error("local_storage");
    await syncNotebook();refreshCloudView();accountMessage("이 브라우저의 기록을 내 계정으로 가져왔어요.");
  } catch {accountMessage("기록을 가져오지 못했어요. 기존 브라우저 기록은 그대로 남아 있어요.",true);}
  finally {$("account-import-guest").disabled=false;}
});
async function accountDocuments(id,value) {
  if(!accountUser || !accountClient)return null;
  const owner=accountUser.id;
  if(value){
    await accountClient.uploadDocument(id,value.blob);
    if(accountUser?.id !== owner)throw new Error("계정이 변경됐어요. 다시 시도해 주세요.");
    return value;
  }
  const blob=await accountClient.downloadDocument(id);
  if(accountUser?.id !== owner)throw new Error("계정이 변경됐어요.");
  const question=Object.values(data.bank).find(q=>q.documentId === id);
  return {blob,name:question?.documentName || "첨부 원본"};
}
async function resetCloudNotebook() {
  if(!accountUser)return;
  const owner=accountUser.id;
  if(syncJob)await syncJob.catch(()=>{});
  clearTimeout(syncTimer);
  const row=await accountClient.resetNotebook();
  if(accountUser?.id !== owner)throw new Error("계정이 변경됐어요.");
  cloudBase=notebookSnapshot(row.payload);cloudRevision=row.revision;cloudGeneration=row.generation;
  saveSyncMeta();cloudStatus="동기화 완료";renderAccount();
}
window.addEventListener("notebook-changed",scheduleSync);
window.addEventListener("storage",event=>{if(event.key === storageKey)scheduleSync();});
async function refreshAccountAndSync() {if(accountClient){await accountClient.refreshSession();await syncNotebook();}}
window.addEventListener("online",()=>refreshAccountAndSync().catch(()=>{}));
window.addEventListener("focus",()=>refreshAccountAndSync().catch(()=>{}));
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshAccountAndSync().catch(()=>{});});
setInterval(()=>{if(!document.hidden)refreshAccountAndSync().catch(()=>{});},60_000);

async function initializeAccount() {
  renderAccount();
  try {
    const response=await fetch("/api/account-config",{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error("config");
    const config=await response.json();
    if(!config.enabled){accountMessage("로그인 연결을 준비하고 있어요. 지금은 브라우저에 기록을 저장할 수 있어요.");return;}
    accountClient=createNotebookClient();
    accountClient.onAuthChange(user=>switchAccount(user));
    await switchAccount(await accountClient.refreshSession());
  } catch {accountMessage("로그인 연결을 확인하지 못했어요. 새로고침해서 다시 시도해 주세요.",true);}
  finally {authReady=true;renderAccount();}
}
accountReady=initializeAccount().finally(()=>captureFromAddress());
