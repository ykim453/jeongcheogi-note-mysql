import { SUBJECTS } from "../lib/catalog.js";

export function ReviewView({
  data,
  findQuestion,
  reviewFilter,
  setReviewFilter,
  subjectFilter,
  setSubjectFilter,
  captureBanner,
  onRetryCapture,
  onStartReview,
  onDeleteQuestion,
  onGoLibrary,
}) {
  const visible = Object.entries(data.records || {})
    .map(([id, record]) => ({ question: findQuestion(id), record }))
    .filter(
      ({ question, record }) =>
        question &&
        !record.removedAt &&
        (reviewFilter === "memo" ? !!record.memo : record.review === reviewFilter)
    );

  const filtered = visible
    .filter(({ question }) => subjectFilter === "all" || question.subject === Number(subjectFilter))
    .sort((a, b) => a.question.subject - b.question.subject || (b.record.updatedAt || 0) - (a.record.updatedAt || 0));

  const visibleIds = filtered.map(({ question }) => question.id);

  return (
    <section aria-label="저장한 문제">
      {captureBanner && (
        <section className="card capture-result strip" role="status">
          {captureBanner.error ? (
            <>
              <p className="error">{captureBanner.error}</p>
              {captureBanner.retryable && (
                <button type="button" className="btn primary" onClick={onRetryCapture}>
                  저장 다시 시도
                </button>
              )}
            </>
          ) : (
            <>
              <div>
                <h2>
                  {captureBanner.question.title} {captureBanner.question.number}번 저장 완료
                </h2>
                <p className="dim">
                  {SUBJECTS[captureBanner.question.subject]} 오답노트에 저장했어요. 다음에 이 브라우저로 접속해 복습할 수 있어요.
                </p>
              </div>
              <button
                type="button"
                className="btn primary"
                onClick={() => onStartReview([captureBanner.question.id], 0)}
              >
                지금 다시 풀기
              </button>
            </>
          )}
        </section>
      )}

      <div className="row filters" aria-label="오답 상태">
        {[
          ["pending", "복습 대기"],
          ["done", "복습 완료"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="btn"
            aria-pressed={reviewFilter === id}
            onClick={() => setReviewFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="row filters subject-filters" aria-label="과목">
        {[["all", "전체"], ...SUBJECTS.map((name, i) => [String(i), name])].map(([id, label]) => {
          const count = visible.filter(({ question }) => id === "all" || question.subject === Number(id)).length;
          return (
            <button
              key={id}
              type="button"
              className="btn subject-filter"
              aria-label={`${label}, ${count}문제`}
              aria-pressed={subjectFilter === id}
              onClick={() => setSubjectFilter(id)}
            >
              <span className="subject-count" aria-hidden="true">{count}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {filtered.length ? (
        <div className="collection">
          {filtered.map(({ question, record }) => (
            <article key={question.id} className="card record">
              <div className="row between">
                <div className="row">
                  <span className="kicker">{SUBJECTS[question.subject]}</span>
                  <span className="dim small">
                    {question.title} · {question.number}번
                  </span>
                </div>
                {record.review && (
                  <span className={`state ${record.review === "done" ? "done" : ""}`}>
                    {record.review === "done" ? "복습 완료" : "복습 대기"}
                  </span>
                )}
              </div>
              <h3 className="question-area">{question.stem || `${question.title} ${question.number}번`}</h3>
              {question.provider === "gichulkok" && (
                <p className="source-note">
                  기출콕 · {question.kind === "reconstructed" ? "복원문제" : "공개 기출"}
                </p>
              )}
              {record.memo && <p className="dim small">{record.memo}</p>}
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const idx = visibleIds.indexOf(question.id);
                    onStartReview(visibleIds, idx >= 0 ? idx : 0);
                  }}
                >
                  {reviewFilter === "memo" ? "문제와 메모 보기" : "다시 풀기"}
                </button>
                <button type="button" className="btn danger" onClick={() => onDeleteQuestion(question.id)}>
                  문제 삭제
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section className="card empty">
          <h2>표시할 문제가 없어요</h2>
          <p className="dim">기출 자료에서 문제를 저장하면 여기에 표시됩니다.</p>
          <button className="btn" type="button" onClick={onGoLibrary}>
            기출 자료 보기
          </button>
        </section>
      )}
    </section>
  );
}
