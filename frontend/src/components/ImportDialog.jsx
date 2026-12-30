import { useEffect, useRef, useState } from "react";
import { SUBJECTS } from "../lib/catalog.js";
import { aiApi } from "../lib/api.js";
import { parseBank } from "../lib/parseBank.js";
import { Modal } from "./Modal.jsx";

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("파일을 읽지 못했어요. 다시 선택해 주세요."));
    reader.readAsDataURL(file);
  });
}

export function ImportDialog({ open, onClose, onSaveBank, onPreviewOriginal }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(5);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(null);
  const [bankTitle, setBankTitle] = useState("");
  const [items, setItems] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const controllerRef = useRef(null);

  useEffect(() => {
    if (!open) {
      controllerRef.current?.abort();
      controllerRef.current = null;
      setSelectedFile(null);
      setDraft(null);
      setItems([]);
      setConfirmed(false);
      setError("");
      setLoading(false);
      setSaving(false);
    }
  }, [open]);

  const isPdf = selectedFile && (/\.pdf$/i.test(selectedFile.name) || selectedFile.type === "application/pdf");

  async function handleExtract() {
    if (!selectedFile || !selectedFile.size || selectedFile.size > 8_000_000) {
      setError("8MB 이하의 사진·PDF 파일을 선택해 주세요.");
      return;
    }
    const ext = selectedFile.name.split(".").pop()?.toLowerCase();
    const mimeType = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }[ext];
    if (!mimeType) {
      setError("PNG, JPG, WEBP, PDF 파일을 선택해 주세요.");
      return;
    }
    const start = mimeType === "application/pdf" ? Number(startPage) : 1;
    const end = mimeType === "application/pdf" ? Number(endPage) : 1;
    if (![start, end].every(Number.isInteger) || start < 1 || end < start || end > 1000 || end - start >= 5) {
      setError("PDF는 시작 페이지부터 최대 5페이지씩 선택해 주세요.");
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError("문제와 보기를 읽고 있어요. 최대 1분 정도 걸릴 수 있어요.");

    try {
      const data = await readFileBase64(selectedFile);
      if (controller.signal.aborted) return;
      const res = await aiApi.extract({ mimeType, data, startPage: start, endPage: end }, controller.signal);
      if (!res.ok) {
        const fallback =
          res.status === 429
            ? "오늘 AI 사용 한도에 도달했어요. 내일(한국 시간 자정) 다시 이용해 주세요."
            : "파일을 변환하지 못했어요.";
        throw new Error(res.data?.error || fallback);
      }
      const result = res.data;
      if (!Array.isArray(result?.questions) || !result.questions.length) {
        throw new Error("가져올 문제를 찾지 못했어요.");
      }

      const buf = await selectedFile.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      const hash = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("").slice(0, 24);
      const exam = `file-${hash}-${start}-${end}`;

      const used = new Set();
      const mapped = result.questions.map((q) => {
        let num = q.number;
        if (!Number.isInteger(num) || num < 1 || num > 300 || used.has(num)) {
          num = 1;
          while (used.has(num)) num++;
        }
        used.add(num);
        return {
          included: true,
          number: num,
          page: q.page,
          subject: q.subject || "",
          stem: q.stem || "",
          options: [...(q.options || ["", "", "", ""])],
          answer: q.answer ? String(q.answer) : "",
          explanation: q.explanation || "",
          warning: [
            q.warning,
            q.needsVisual ? "그림·도표는 원본 확인 버튼으로 함께 확인하세요." : "",
            !q.answer ? "파일에서 정답을 확인하지 못했어요. 정답 번호를 선택해 주세요." : "",
          ]
            .filter(Boolean)
            .join(" "),
          needsVisual: !!q.needsVisual,
        };
      });

      setDraft({
        exam,
        file: new Blob([selectedFile], { type: mimeType }),
        filename: selectedFile.name,
        mimeType,
        startPage: start,
        endPage: end,
        notice: result.notice || "",
        count: result.questions.length,
      });
      setBankTitle((result.title || selectedFile.name.replace(/\.[^.]+$/, " ").trim()).slice(0, 100));
      setItems(mapped);
      setConfirmed(false);
      setError("");
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.name === "TimeoutError" ? "변환 시간이 길어지고 있어요. 더 적은 페이지로 다시 시도해 주세요." : err.message);
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!draft || !confirmed) return;
    setSaving(true);
    setError("");
    try {
      const chosen = items.filter((it) => it.included);
      if (!chosen.length) throw new Error("저장할 문제를 하나 이상 선택해 주세요.");
      const bank = parseBank({
        exam: draft.exam,
        title: bankTitle.trim(),
        questions: chosen.map((it) => ({
          number: Number(it.number),
          subject: it.subject,
          stem: it.stem,
          options: it.options,
          answer: Number(it.answer),
          explanation: it.explanation,
        })),
      });
      bank.forEach((q, idx) => {
        q.documentId = draft.exam;
        q.documentName = draft.filename;
        q.sourcePage = chosen[idx].page;
        q.needsVisual = chosen[idx].needsVisual;
      });
      await onSaveBank(bank, { id: draft.exam, blob: draft.file, name: draft.filename });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function updateItem(index, patch) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  return (
    <Modal open={open} onClose={onClose} titleId="import-title" className="wide">
      <div className="row between">
        <h2 id="import-title">문제 파일 가져오기</h2>
        <button type="button" className="btn ghost" onClick={onClose}>
          닫기
        </button>
      </div>
      <p className="dim small">사진·PDF를 객관식 문제로 변환해요. 추출한 내용과 정답을 확인한 뒤 저장하세요.</p>

      {!draft ? (
        <div>
          <div className="fields">
            <label>
              사진·PDF 파일
              <input
                type="file"
                className="input"
                accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                disabled={loading}
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null);
                  setError("");
                }}
              />
            </label>
          </div>
          <p className="dim small question-area">8MB 이하의 PNG·JPG·WEBP·PDF 파일을 선택하세요. 한 번에 최대 20문제예요.</p>
          {isPdf && (
            <>
              <div className="two fields">
                <label>
                  PDF 시작 페이지
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={1000}
                    value={startPage}
                    onChange={(e) => setStartPage(Number(e.target.value))}
                  />
                </label>
                <label>
                  PDF 끝 페이지
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={1000}
                    value={endPage}
                    onChange={(e) => setEndPage(Number(e.target.value))}
                  />
                </label>
              </div>
              <p className="dim small">표지 포함 실제 페이지 순서로 최대 5페이지씩 선택하세요.</p>
            </>
          )}
          <p className="helper">
            사진·PDF는 변환을 위해 Gemini에 전송돼요. 개인정보가 없는 문제 파일을 올려 주세요.
          </p>
          <div className="row question-area">
            <button type="button" className="btn primary" disabled={loading} onClick={handleExtract}>
              {loading ? "읽는 중…" : "문제로 변환"}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <p className="helper">
            {draft.count}문제를 찾았어요.{" "}
            {draft.mimeType === "application/pdf" ? `${draft.startPage}~${draft.endPage}페이지 범위예요. ` : ""}
            저장할 문제를 고르고 본문·보기·정답을 확인하세요.{draft.notice ? ` ${draft.notice}` : ""}
          </p>
          <div className="fields">
            <label>
              문제 묶음 이름
              <input
                className="input"
                maxLength={100}
                required
                value={bankTitle}
                onChange={(e) => setBankTitle(e.target.value)}
              />
            </label>
          </div>
          <div className="row question-area">
            <button
              type="button"
              className="btn"
              onClick={() => onPreviewOriginal({ blob: draft.file, name: draft.filename }, draft.startPage)}
            >
              원본 확인
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setDraft(null);
                setItems([]);
                setError("");
              }}
            >
              다른 파일 선택
            </button>
          </div>

          <div className="collection question-area">
            {items.map((it, idx) => (
              <article key={idx} className="import-item">
                <label className="row">
                  <input
                    type="checkbox"
                    checked={it.included}
                    onChange={(e) => {
                      updateItem(idx, { included: e.target.checked });
                      setConfirmed(false);
                    }}
                  />
                  {idx + 1}번째 문제 저장{it.page ? ` · 원본 ${it.page}페이지` : ""}
                </label>
                {it.warning && <p className="import-warning">{it.warning}</p>}
                <fieldset className="fields" disabled={!it.included}>
                  <div className="two">
                    <label>
                      문항 번호
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={300}
                        required
                        value={it.number}
                        onChange={(e) => updateItem(idx, { number: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      과목
                      <select
                        className="input"
                        required
                        value={it.subject}
                        onChange={(e) => updateItem(idx, { subject: e.target.value })}
                      >
                        <option value="">과목 선택</option>
                        {SUBJECTS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    문제 본문
                    <textarea
                      className="input"
                      rows={4}
                      maxLength={3500}
                      required
                      value={it.stem}
                      onChange={(e) => updateItem(idx, { stem: e.target.value })}
                    />
                  </label>
                  {it.options.map((opt, j) => (
                    <label key={j}>
                      {j + 1}번 보기
                      <textarea
                        className="input"
                        rows={2}
                        maxLength={1500}
                        required
                        value={opt}
                        onChange={(e) => {
                          const nextOpts = [...it.options];
                          nextOpts[j] = e.target.value;
                          updateItem(idx, { options: nextOpts });
                        }}
                      />
                    </label>
                  ))}
                  <label>
                    정답 번호
                    <select
                      className="input"
                      required
                      value={it.answer}
                      onChange={(e) => updateItem(idx, { answer: e.target.value })}
                    >
                      <option value="">정답 선택 필요</option>
                      {[1, 2, 3, 4].map((v) => (
                        <option key={v} value={String(v)}>{v}번</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    해설 <span className="dim small">선택</span>
                    <textarea
                      className="input"
                      rows={2}
                      maxLength={4000}
                      value={it.explanation}
                      onChange={(e) => updateItem(idx, { explanation: e.target.value })}
                    />
                  </label>
                </fieldset>
              </article>
            ))}
          </div>

          <label className="row question-area">
            <input
              type="checkbox"
              required
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            선택한 문제의 본문·보기·정답을 확인했어요.
          </label>
          <button type="submit" className="btn primary question-area" disabled={saving}>
            확인한 문제 저장 후 풀기
          </button>
        </form>
      )}

      {error && (
        <p className="status error" role="status">
          {error}
        </p>
      )}
    </Modal>
  );
}
