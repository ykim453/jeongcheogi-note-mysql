import { useEffect, useState } from "react";
import { Modal } from "./Modal.jsx";

export function AccountDialog({
  open,
  onClose,
  user,
  authReady,
  cloudStatus,
  onLogin,
  onRegister,
  onLogout,
  onRetrySync,
  onImportGuest,
}) {
  const [mode, setMode] = useState("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", error: false });

  useEffect(() => {
    if (!open) {
      setPassword("");
      setConfirm("");
      setBusy(false);
    } else {
      setMessage({ text: "", error: false });
    }
  }, [open]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (mode === "signup" && password !== confirm) {
      setMessage({ text: "비밀번호가 서로 달라요.", error: true });
      return;
    }
    setBusy(true);
    setMessage({ text: "처리 중…", error: false });
    try {
      if (mode === "signin") {
        await onLogin(username, password);
      } else {
        await onRegister(username, password);
      }
      setPassword("");
      setConfirm("");
      setMode("signin");
      setMessage({ text: "로그인했어요.", error: false });
    } catch (error) {
      setMessage({ text: error.message || "요청을 완료하지 못했어요.", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setMessage({ text: "", error: false });
    try {
      await onLogout();
      setMode("signin");
      setMessage({ text: "로그아웃했어요.", error: false });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportGuest() {
    setBusy(true);
    setMessage({ text: "", error: false });
    try {
      await onImportGuest();
      setMessage({ text: "이 브라우저의 기록을 내 계정으로 가져왔어요.", error: false });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  const syncFailed = cloudStatus.startsWith("동기화 대기");
  const displaySync = syncFailed
    ? "연결을 확인해 주세요."
    : cloudStatus === "동기화 완료"
      ? "자동 저장됨"
      : cloudStatus;

  return (
    <Modal open={open} onClose={onClose} titleId="account-title" className={user ? "compact" : ""}>
      <div className="row between">
        <h2 id="account-title">{user ? "내 계정" : mode === "signup" ? "회원가입" : "로그인"}</h2>
        <button type="button" className="btn ghost" onClick={onClose}>
          닫기
        </button>
      </div>

      {user ? (
        <section>
          <div className="account-identity">
            <div>
              <span className="small dim">아이디</span>
              <p className="account-username">{user.username}</p>
            </div>
            <button className="btn" type="button" disabled={busy} onClick={handleLogout}>
              로그아웃
            </button>
          </div>
          <div className="row account-status">
            <p className="small dim" role="status">{displaySync}</p>
            {syncFailed && (
              <button
                className="btn ghost"
                type="button"
                onClick={() => {
                  setMessage({ text: "", error: false });
                  onRetrySync();
                }}
              >
                다시 시도
              </button>
            )}
          </div>
          <div className="account-import">
            <button className="btn ghost" type="button" disabled={busy} onClick={handleImportGuest}>
              로그인 전 기록 가져오기
            </button>
          </div>
        </section>
      ) : (
        <section>
          <p className="dim small question-area">
            {mode === "signup"
              ? "아이디와 비밀번호로 가입하세요."
              : "로그인하면 내 문제·메모·복습 기록을 다른 기기에서도 볼 수 있어요."}
          </p>
          <div className="row question-area auth-tabs" role="group" aria-label="로그인 메뉴">
            <button
              className="btn"
              type="button"
              aria-pressed={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setMessage({ text: "", error: false });
              }}
            >
              로그인
            </button>
            <button
              className="btn"
              type="button"
              aria-pressed={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setMessage({ text: "", error: false });
              }}
            >
              회원가입
            </button>
          </div>
          <form className="fields" onSubmit={handleSubmit}>
            <label>
              아이디
              <input
                type="text"
                className="input"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label>
              비밀번호
              <input
                type="password"
                className="input"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {mode === "signup" && (
              <label>
                비밀번호 확인
                <input
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
            )}
            <button className="btn primary" type="submit" disabled={!authReady || busy}>
              {mode === "signup" ? "회원가입" : "로그인"}
            </button>
          </form>
        </section>
      )}

      {message.text && (
        <p className={`status ${message.error ? "error" : ""}`.trim()} role="status">
          {message.text}
        </p>
      )}
    </Modal>
  );
}
