const PAGE_COPY = {
  practice: ["문제 풀기", "저장한 문제를 풀고 틀린 문제를 과목별로 복습하세요."],
  review: ["오답노트", "저장한 문제를 과목별로 찾아 다시 풀어보세요."],
  library: ["기출 자료", "2020~2026년 기출·복원문제를 열고, 필요한 문제를 저장해 복습하세요."],
};

export function Hero({ view, todayReviewCount, onOpenHistory }) {
  const [title, description] = PAGE_COPY[view] || PAGE_COPY.practice;
  return (
    <div className="hero">
      <div>
        <p className="eyebrow">정보처리기사 필기</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="hero-metrics" aria-label="학습 현황">
        <button
          type="button"
          className="metric metric-button"
          aria-haspopup="dialog"
          onClick={onOpenHistory}
        >
          <span>오늘 복습</span>
          <strong>{todayReviewCount}</strong>
          <small>문제</small>
          <span className="metric-link">날짜별 기록 ›</span>
        </button>
      </div>
    </div>
  );
}
