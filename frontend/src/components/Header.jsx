export function Header({ view, pendingCount, user, onNavigate, onOpenAccount }) {
  return (
    <header className="app-header">
      <div className="top">
        <a
          className="brand"
          href="#practice"
          aria-label="EXAM NOTE 정보처리기사 오답노트"
          onClick={(event) => {
            event.preventDefault();
            onNavigate("practice");
          }}
        >
          <img
            className="brand-logo"
            src="/logo-exam-note-white.png"
            alt="EXAM NOTE 정보처리기사 오답노트"
            width="349"
            height="160"
            decoding="async"
          />
          <span className="sr">정처기 오답노트</span>
        </a>
        <nav className="tabs" aria-label="학습 메뉴">
          <button
            type="button"
            className="tab"
            aria-current={view === "practice" ? "page" : "false"}
            onClick={() => onNavigate("practice")}
          >
            문제 풀기
          </button>
          <button
            type="button"
            className="tab"
            aria-current={view === "review" ? "page" : "false"}
            onClick={() => onNavigate("review")}
          >
            오답노트
            {pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
          </button>
          <button
            type="button"
            className="tab"
            aria-current={view === "library" ? "page" : "false"}
            onClick={() => onNavigate("library")}
          >
            기출 자료
          </button>
        </nav>
        <button
          type="button"
          className="btn account-button"
          aria-haspopup="dialog"
          onClick={onOpenAccount}
        >
          {user ? "내 계정" : "로그인"}
        </button>
      </div>
    </header>
  );
}
