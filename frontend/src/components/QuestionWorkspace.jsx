import { useEffect, useRef, useState } from "react";
import { SUBJECTS, examLink, isGraded, safeQuestionImage, safeSourceUrl } from "../lib/catalog.js";
import { aiApi } from "../lib/api.js";

function QuestionImage({ src, alt }) {
  const [failed, setFailed] = useState(false);
  const safe = safeQuestionImage(src);
  if (!safe) return null;
  if (failed) {
    return <p className="helper">그림을 불러오지 못했어요. 기출 원문 열기로 확인해 주세요.</p>;
  }
  return (
    <img
      className="question-image"
      src={safe}
      alt={alt || "문제 그림"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

const HINTS = ["힌트만 알려줘", "핵심 개념 설명해줘", "선택지 비교해줘"];

export function QuestionWorkspace({
  session,
  question,
  record,
  canDelete,
  storageIssue,
  aiStatus,
  chats,
  setChats,
  memoDrafts,
  setMemoDrafts,
  onSelectChoice,
  onCheckAnswer,
  onNextQuestion,
  onMarkStatus,
  onSaveMemo,
  onDeleteQuestion,
  onBackToReview,
  onViewUpload,
}) {
  const [tutorExpanded, setTutorExpanded] = useState(false);
  const [memoStatus, setMemoStatus] = useState("");
  const chatlogRef = useRef(null);
  const askInputRef = useRef(null);

  const chat = chats[question.id] || { messages: [], draft: "", pending: false, error: "" };
  const memoValue = memoDrafts[question.id] ?? record.memo ?? "";

  useEffect(() => {
    setMemoStatus("");
  }, [question.id]);

  useEffect(() => {
    if (chatlogRef.current) {
      chatlogRef.current.scrollTop = chatlogRef.current.scrollHeight;
    }
  }, [chat.messages.length, question.id]);

  const empty = question.empty === true;
  const hasGrade = isGraded(question);
  const graded = session.result !== null;
  const source = safeSourceUrl(question.sourceUrl) || examLink(question.exam);
  const title = empty ? "복습할 문제가 없어요" : question.stem || `${question.title} ${question.number}번`;

  function updateChat(updater) {
    setChats((prev) => {
      const current = prev[question.id] || { messages: [], draft: "", pending: false, error: "" };
      return { ...prev, [question.id]: updater(current) };
    });
  }

  async function handleAskTutor(event) {
    event?.preventDefault();
    const message = (chat.draft || "").trim();
    if (!message || chat.pending || !aiStatus.enabled) return;

    const history = chat.messages.slice(-6).map(({ role, text }) => ({ role, text }));
    updateChat((c) => ({
      ...c,
      error: "",
      pending: true,
      draft: "",
      messages: [...c.messages, { role: "user", text: message }],
    }));

    try {
      const res = await aiApi.tutor({
        question: {
          subject: SUBJECTS[question.subject],
          title: question.title,
          number: question.number,
          stem: question.stem,
          options: question.options,
          selected: session.selected,
          answer: session.result ? question.answer : null,
        },
        message,
        history,
      });
      if (!res.ok) {
        const fallback =
          res.status === 429
            ? "오늘 AI 사용 한도에 도달했어요. 내일(한국 시간 자정) 다시 이용해 주세요."
            : "AI 연결에 문제가 생겼어요. 다시 시도해 주세요.";
        throw new Error(res.data?.error || fallback);
      }
      updateChat((c) => ({
        ...c,
        pending: false,
        messages: [...c.messages, { role: "assistant", text: res.data.answer }],
      }));
    } catch (error) {
      updateChat((c) => ({
        ...c,
        pending: false,
        messages: c.messages.slice(0, -1),
        draft: c.draft || message,
        error: error instanceof TypeError ? "AI 서버에 연결할 수 없어요. 다시 시도해 주세요." : error.message,
      }));
    }
  }

  const aiStatusMessage =
    chat.error ||
    (chat.pending
      ? "답변을 작성하고 있어요."
      : aiStatus.enabled === true
        ? ""
        : aiStatus.enabled === false
          ? `${aiStatus.provider === "gemini" ? "Gemini" : "OpenAI"} 연결을 준비하고 있어요. 서버에 API 키를 설정하면 여기서 질문할 수 있어요.`
          : "AI 연결 상태 확인 중");

  return (
    <div className="workspace">
      <section className="card question" aria-labelledby="question-heading">
        <div className="question-body">
          <div className="row between">
            <span className="kicker">{session.label}</span>
            <span className="dim small">
              <strong>{empty ? 0 : session.index + 1}</strong> / {session.ids.length} 문제
            </span>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-label="풀이 진행"
            aria-valuemin={0}
            aria-valuemax={session.ids.length}
            aria-valuenow={empty ? 0 : session.index + 1}
          >
            <i style={{ width: `${((empty ? 0 : session.index + 1) / Math.max(1, session.ids.length)) * 100}%` }} />
          </div>
          <div className="row between">
            <p className="dim small">
              {empty ? "추가한 문제를 이곳에서 복습할 수 있어요." : SUBJECTS[question.subject] + " · " + question.number + "번"}
            </p>
            {session.review && (
              <button type="button" className="btn ghost" onClick={onBackToReview}>
                목록으로
              </button>
            )}
          </div>
          <h2 className="qtext" tabIndex={-1} id="question-heading">
            {title}
          </h2>
          {question.documentId && (
            <div className="row strip">
              <button type="button" className="btn" onClick={() => onViewUpload(question)}>
                첨부 원본 보기
              </button>
              {question.needsVisual && (
                <span className="source-note">그림·도표는 원본과 함께 확인하세요.</span>
              )}
            </div>
          )}
          {question.kind === "reconstructed" && (
            <p className="source-note">복원문제 · 실제 시험의 표현이나 선택지와 다를 수 있어요.</p>
          )}
          {Array.isArray(question.images) &&
            question.images.map((src, i) => (
              <QuestionImage key={`${src}-${i}`} src={src} alt={question.imageAlts?.[i] || "문제에 포함된 그림"} />
            ))}
          {question.options?.length ? (
            <div className="choices" role="group" aria-label="선택지">
              {question.options.map((choice, i) => {
                const value = i + 1;
                const state = !graded ? "" : value === question.answer ? "good" : value === session.selected ? "bad" : "";
                const stateLabel = state === "good" ? "정답" : state === "bad" ? "오답" : "";
                return (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${state}`.trim()}
                    aria-pressed={session.selected === value}
                    disabled={graded}
                    onClick={() => onSelectChoice(value)}
                  >
                    <span className="choice-num">{value}</span>
                    <span>
                      {choice}
                      {Array.isArray(question.optionImages?.[i]) &&
                        question.optionImages[i].map((src, idx) => (
                          <QuestionImage
                            key={`${src}-${idx}`}
                            src={src}
                            alt={question.optionImageAlts?.[i]?.[idx] || `${value}번 보기 그림`}
                          />
                        ))}
                      {stateLabel && <span className="sr"> {stateLabel}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="helper">기출 원문을 열어 다시 풀고 복습 결과를 표시하세요.</p>
          )}
          {graded && (
            <div className={`feedback ${session.result === "correct" ? "correct" : "wrong"}`} role="status">
              <strong>
                {session.result === "correct"
                  ? "정답이에요."
                  : `틀렸어요. 정답은 ${question.answer}번이에요.${storageIssue ? "" : " 오답노트에 저장했어요."}`}
              </strong>
              {question.explanation ? `\n${question.explanation}` : ""}
            </div>
          )}
        </div>
        <div className="row between actions">
          <div className="row">
            {source && (
              <a className="btn" href={source} target="_blank" rel="noopener noreferrer">
                기출 원문 열기
              </a>
            )}
            {canDelete && (
              <button type="button" className="btn danger" onClick={() => onDeleteQuestion(question.id)}>
                문제 삭제
              </button>
            )}
          </div>
          <div className="row">
            {empty ? <p className="dim">기출 자료에서 문제를 추가해 주세요.</p> : hasGrade ? (
              graded ? (
                <button type="button" className="btn primary" onClick={onNextQuestion}>
                  {session.index + 1 === session.ids.length
                    ? session.review
                      ? "목록으로 돌아가기"
                      : "결과 보기"
                    : "다음 문제"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={session.selected === null}
                  onClick={() => onCheckAnswer(question)}
                >
                  정답 확인
                </button>
              )
            ) : (
              <>
                <button type="button" className="btn" onClick={() => onMarkStatus(question.id, "pending")}>
                  아직 어려워요
                </button>
                <button type="button" className="btn primary" onClick={() => onMarkStatus(question.id, "done")}>
                  다시 풀었어요
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <aside className={`stack study-tools ${tutorExpanded ? "is-tutor-expanded" : ""}`} aria-label="학습 도구">
        <section className="card ai-panel" aria-labelledby="ai-title">
          <div className="title-row">
            <span className="icon" aria-hidden="true">✦</span>
            <h3 id="ai-title">AI 질문하기</h3>
            <button
              type="button"
              className="btn ghost tutor-toggle"
              aria-label={tutorExpanded ? "AI 튜터 축소" : "AI 튜터 확대"}
              title={tutorExpanded ? "AI 튜터 축소" : "AI 튜터 확대"}
              aria-expanded={tutorExpanded}
              onClick={() => setTutorExpanded((v) => !v)}
            >
              {tutorExpanded ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
                </svg>
              )}
            </button>
          </div>
          <p className="dim small">
            {question.stem
              ? question.options
                ? "질문을 보내면 문제와 선택지가 함께 전달돼요."
                : "문제 본문이 함께 전달돼요. 선택지가 필요하면 질문에 붙여 넣어 주세요."
              : "원문 내용을 질문에 같이 붙여 넣어 주세요."}
          </p>
          {aiStatusMessage && (
            <div className="helper" role="status">
              {aiStatusMessage}
            </div>
          )}
          {(
            <>
              <p className="dim small question-area">
                {aiStatus.provider === "gemini"
                  ? "Gemini가 답변해요. 개인정보는 입력하지 마세요."
                  : "OpenAI가 답변해요."}
              </p>
              <div className="pills" aria-label="추천 질문">
                {HINTS.map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    className="pill"
                    onClick={() => {
                      updateChat((c) => ({ ...c, draft: hint }));
                      askInputRef.current?.focus();
                    }}
                  >
                    {hint}
                  </button>
                ))}
              </div>
              <div className="chatlog" ref={chatlogRef} aria-label="이 문제의 AI 대화" aria-live="polite">
                {chat.messages.map((m, idx) => (
                  <div key={idx} className={`chat ${m.role}`}>
                    <strong>{m.role === "user" ? "나" : "AI 튜터"}</strong>
                    {m.text}
                  </div>
                ))}
              </div>
              <form className="askbar question-area" onSubmit={handleAskTutor}>
                <label className="sr" htmlFor="ask-input">AI에 질문</label>
                <textarea
                  ref={askInputRef}
                  className="input"
                  id="ask-input"
                  rows={2}
                  maxLength={3000}
                  placeholder="어떤 부분이 헷갈리나요?"
                  enterKeyHint="send"
                  aria-describedby="ask-shortcuts"
                  required
                  value={chat.draft}
                  onChange={(e) => updateChat((c) => ({ ...c, draft: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                    e.preventDefault();
                    if (!e.repeat && !chat.pending) handleAskTutor();
                  }}
                />
                <button type="submit" className="btn primary send-btn" disabled={chat.pending || !aiStatus.enabled}>
                  전송
                </button>
                <p className="ask-shortcuts" id="ask-shortcuts">
                  Enter 전송 · Shift+Enter 줄바꿈
                </p>
              </form>
            </>
          )}
        </section>

        <section className="card memo-card" aria-labelledby="memo-title">
          <div className="title-row">
            <span className="icon note" aria-hidden="true">≡</span>
            <h3 id="memo-title">내 메모</h3>
          </div>
          <label className="sr" htmlFor="memo-input">문제에 대한 메모</label>
          <textarea
            className="input question-area"
            id="memo-input"
            rows={3}
            maxLength={4000}
            placeholder="왜 헷갈렸는지, 다음에 떠올릴 힌트를 적어보세요."
            value={memoValue}
            onChange={(e) => {
              const val = e.target.value;
              setMemoDrafts((prev) => ({ ...prev, [question.id]: val }));
              setMemoStatus("저장 전");
            }}
          />
          <div className="row between question-area memo-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const saved = onSaveMemo(question.id, memoValue.trim());
                if (saved) {
                  setMemoDrafts((prev) => {
                    const copy = { ...prev };
                    delete copy[question.id];
                    return copy;
                  });
                }
                setMemoStatus(saved ? "저장했어요" : "현재 창에만 반영했어요");
              }}
            >
              메모 저장
            </button>
            <span className="status" role="status">{memoStatus}</span>
          </div>
        </section>
      </aside>
    </div>
  );
}
