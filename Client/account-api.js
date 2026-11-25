// Same-origin ASP.NET Core API. MySQL and session cookies stay on the server.
function createNotebookClient() {
  let member = null;
  const listeners = [];
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("jeongcheogi-account") : null;
  async function request(path, options = {}) {
    const response = await fetch(path, {credentials:"same-origin", signal:AbortSignal.timeout(20000), ...options,
      headers:{...(member ? {"X-Account-Id":member.id} : {}),...options.headers}});
    if (!response.ok) {
      const result = await response.json().catch(()=>({}));
      if (result.code === "unauthenticated" || result.code === "account_changed") setTimeout(()=>refreshSession().catch(()=>{}),0);
      throw Object.assign(new Error(result.error || "요청을 처리하지 못했어요."),{code:result.code});
    }
    return response;
  }
  const json = async(path, method, body) => (await request(path,{method,headers:{"Content-Type":"application/json"},body:body === undefined ? undefined : JSON.stringify(body)})).json();
  async function setMember(user) {member=user;for(const callback of listeners)await callback(user);}
  async function refreshSession() {
    const response=await fetch("/api/auth/session",{credentials:"same-origin",signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error("session_unavailable");
    const result=await response.json();
    if(result.user?.id !== member?.id)await setMember(result.user || null);
    return member;
  }
  channel?.addEventListener("message",()=>refreshSession().catch(()=>{}));
  return {
    onAuthChange(callback){listeners.push(callback);},
    refreshSession,
    async authenticate(username,password,signup){const result=await json(signup ? "/api/auth/signup" : "/api/auth/login","POST",{username,password});await setMember(result.user);channel?.postMessage("changed");return result;},
    async signOut(){await json("/api/auth/logout","POST",{});await setMember(null);channel?.postMessage("changed");},
    async getNotebook(){return (await request("/api/notebook")).json();},
    saveNotebook(revision,generation,payload){return json("/api/notebook","PUT",{expectedRevision:revision,expectedGeneration:generation,payload});},
    resetNotebook(){return json("/api/notebook/reset","POST",{});},
    async uploadDocument(id,blob){await request(`/api/documents/${encodeURIComponent(id)}`,{method:"PUT",headers:{"Content-Type":blob.type},body:blob});},
    async downloadDocument(id){return (await request(`/api/documents/${encodeURIComponent(id)}`)).blob();}
  };
}
