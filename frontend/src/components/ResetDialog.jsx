import { useEffect, useState } from "react";
import { Modal } from "./Modal.jsx";

export function ResetDialog({ open, onClose, isLoggedIn, hasBackup, onReset, onRestore }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (open) {
      setMessage("");
      setBusy(false);
    }
  }, [open]);

  async function handleReset() {
    setBusy(true);
    try {
      await onReset();
      setMessage("초기화했어요. 필요하면 이 창의 ‘초기화 취소’로 복원할 수 있어요.");
    } catch (error) {
      setMessage(error.message || "초기화하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    setBusy(true);
    try {
      await onRestore();
      setMessage("초기화 전 기록을 복원했어요.");
    } catch (error) {
      setMessage(error.message || "복원하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} titleId="reset-title">
      <div className="row between">
        <h2 id="reset-title">학습 기록 초기화</h2>
        <button className="btn ghost" type="button" onClick={onClose}>
          닫기
        </button>
      </div>
      <p className="question-area">
        {isLoggedIn
          ? "내 계정의 저장 문제·메모·복습 기록을 초기화해요. 다른 기기에도 반영됩니다."
          : "이 브라우저의 저장 문제·메모·복습 기록을 초기화해요."}
      </p>
      <p className="dim small question-area">
        초기화 전 기록은 이 브라우저에 보관하며, ‘초기화 취소’로 복원할 수 있어요.
      </p>
      <div className="row question-area">
        <button className="btn danger" type="button" disabled={busy} onClick={handleReset}>
          전체 초기화
        </button>
        {hasBackup && (
          <button className="btn" type="button" disabled={busy} onClick={handleRestore}>
            초기화 취소
          </button>
        )}
      </div>
      <p className="status" role="status">{message}</p>
    </Modal>
  );
}
