import { useEffect, useState } from "react";
import { EXAMS, SUBJECTS } from "../lib/catalog.js";
import { Modal } from "./Modal.jsx";

export function RecordDialog({ open, initialExam, onClose, onSave }) {
  const [examId, setExamId] = useState(EXAMS[0].id);
  const [number, setNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [stem, setStem] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [answer, setAnswer] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setExamId(initialExam || EXAMS[0].id);
      setNumber("");
      setSubject("");
      setStem("");
      setOptionsText("");
      setAnswer("");
      setMemo("");
      setError("");
    }
  }, [open, initialExam]);

  function handleNumberChange(val) {
    setNumber(val);
    const num = Number(val);
    if (num >= 1 && num <= 100) {
      setSubject(String(Math.floor((num - 1) / 20)));
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const exam = EXAMS.find((e) => e.id === examId);
    const num = Number(number);
    const options = optionsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const ans = Number(answer);
    if ((options.length || ans) && (!stem.trim() || options.length !== 4 || !ans)) {
      setError("앱에서 채점하려면 문제 본문, 선택지 4개, 정답 번호를 모두 입력해 주세요.");
      return;
    }
    onSave({
      exam,
      number: num,
      subject: Number(subject),
      stem: stem.trim(),
      options: options.length ? options : undefined,
      answer: ans || undefined,
      memo: memo.trim(),
    });
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} titleId="record-title">
      <form onSubmit={handleSubmit}>
        <div className="row between">
          <h2 id="record-title">기출 오답 추가</h2>
          <button type="button" className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </div>
        <p className="dim small">문항 번호를 저장하면 나중에 기출 원문을 다시 열 수 있어요.</p>
        <div className="fields">
          <label>
            기출 회차
            <select className="input" required value={examId} onChange={(e) => setExamId(e.target.value)}>
              {EXAMS.map((e) => (
                <option key={e.id} value={e.id}>{e.title}</option>
              ))}
            </select>
          </label>
          <div className="two">
            <label>
              문항 번호
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                required
                placeholder="예: 43"
                value={number}
                onChange={(e) => handleNumberChange(e.target.value)}
              />
            </label>
            <label>
              과목
              <select className="input" required value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">과목 선택</option>
                {SUBJECTS.map((name, i) => (
                  <option key={name} value={String(i)}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            문제 본문 또는 제목 <span className="dim small">선택</span>
            <textarea
              className="input"
              rows={2}
              maxLength={3500}
              value={stem}
              onChange={(e) => setStem(e.target.value)}
            />
          </label>
          <details>
            <summary>선택지와 정답 입력</summary>
            <div className="fields">
              <label>
                선택지 4개를 한 줄에 하나씩 입력
                <textarea
                  className="input"
                  rows={4}
                  maxLength={6000}
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                />
              </label>
              <label>
                정답 번호
                <select className="input" value={answer} onChange={(e) => setAnswer(e.target.value)}>
                  <option value="">선택</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                </select>
              </label>
            </div>
          </details>
          <label>
            내 메모
            <textarea
              className="input"
              rows={2}
              maxLength={4000}
              placeholder="헷갈린 개념이나 다음에 확인할 점"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </label>
        </div>
        <p className="status error" role="alert">{error}</p>
        <div className="row">
          <button type="submit" className="btn primary">
            오답노트에 저장
          </button>
        </div>
      </form>
    </Modal>
  );
}
