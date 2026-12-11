// Connect only when an AI feature is used; ordinary study never wakes the API server.
let aiConnection = null;
async function ensureAiConnection(signal) {
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  if (!aiConnection) {
    aiConnection = (async () => {
      const response = await fetch("/api/tutor", {signal:AbortSignal.timeout(90000), cache:"no-store"});
      if (!response.ok) throw new Error("AI 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
      const status = await response.json();
      aiAvailable = status?.enabled === true;
      aiProvider = status?.provider === "openai" ? "openai" : "gemini";
      if (!aiAvailable) throw new Error("AI 연결 설정을 확인 중이에요. 문제 풀기와 메모는 계속 사용할 수 있어요.");
    })();
    aiConnection.finally(() => { aiConnection = null; }).catch(() => {});
  }
  if (!signal) return aiConnection;
  // Cancelling one import must not cancel another tab/panel's shared connection.
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", abort, {once:true});
    aiConnection.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
