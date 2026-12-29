import { useEffect, useState } from "react";
import { readCbtProblemLink, readPastedCbtQuestion } from "../lib/cbtPaste.js";
import { Modal } from "./Modal.jsx";

export function CbtPasteDialog({ open, onClose, onSave }) {
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setLink("");
      setText("");
      setAnswer("");
      setError("");
    }
  }, [open]);

  function handleSubmit(event) {
    event.preventDefault();
    setError("");
    try {
      const question = readCbtProblemLink(link);
      const fields = readPastedCbtQuestion(text, answer);
      onSave(question, fields);
      onClose();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal open={open} onClose={onClose} titleId="cbt-paste-title">
      <form onSubmit={handleSubmit}>
        <div className="row between">
          <h2 id="cbt-paste-title">CBT 문제 추가</h2>
          <button type="button" className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </div>
        <p className="dim small" id="cbt-paste-help">
          CBT에서 ‘AI 질문용 복사’를 눌러 복사한 내용이나 개별 문제 주소를 붙여넣으세요. 주소를 저장하면 바로 복습 화면이 열려요.
        </p>
        <div className="fields">
          <label>
            CBT 개별 문제 주소
            <input
              className="input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={2000}
              aria-describedby="cbt-paste-help"
              placeholder="www.comcbt.com/cbt/problem/15337/1/"
              required
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <details>
            <summary>앱에서 풀 수 있도록 본문과 선택지 추가</summary>
            <div className="fields">
              <label>
                문제 본문과 선택지 4개
                <textarea
                  className="input"
                  rows={6}
                  maxLength={10000}
                  placeholder={"문제 본문\n1. 첫 번째 선택지\n2. 두 번째 선택지\n3. 세 번째 선택지\n4. 네 번째 선택지"}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <label>
                정답 번호
                <select className="input" value={answer} onChange={(e) => setAnswer(e.target.value)}>
                  <option value="">붙여넣은 정답 사용</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                </select>
              </label>
            </div>
          </details>
        </div>
        <p className="status error" role="alert">{error}</p>
        <button type="submit" className="btn primary">
          저장하고 복습 열기
        </button>
      </form>
    </Modal>
  );
}
