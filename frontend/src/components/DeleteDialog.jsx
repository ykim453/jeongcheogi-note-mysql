import { Modal } from "./Modal.jsx";

export function DeleteDialog({ question, error, onCancel, onConfirm }) {
  return (
    <Modal open={!!question} onClose={onCancel} titleId="delete-title">
      <h2 id="delete-title">이 문제를 삭제할까요?</h2>
      {question && (
        <p className="question-area">
          {question.title} · {question.number}번
        </p>
      )}
      <p className="dim small">
        오답노트와 가져온 문제 목록에서 삭제돼요. 삭제 직후 잠시 나타나는 ‘삭제 취소’를 누르면 메모와 풀이 기록도 복원할 수 있어요.
      </p>
      <p className="status error" role="alert">{error}</p>
      <div className="row">
        <button type="button" className="btn" onClick={onCancel}>
          취소
        </button>
        <button type="button" className="btn danger" onClick={onConfirm}>
          삭제
        </button>
      </div>
    </Modal>
  );
}
