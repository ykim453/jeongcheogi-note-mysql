import { useEffect, useState } from "react";
import { visitApi } from "../lib/api.js";

const formatNumber = (n) => n.toLocaleString("ko-KR");
const formatPercent = (row) => (row.visitors ? `${((100 * row.returning) / row.visitors).toFixed(1)}%` : "—");
const formatDate = (day) => day.slice(5).replace("-", "/");

export function VisitInsights() {
  const [codeInput, setCodeInput] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [report, setReport] = useState(null);
  const [days, setDays] = useState(7);
  const [activeBarIndex, setActiveBarIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "방문 통계 · 정처기 오답노트";
    const onPageHide = () => lock();
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  function lock() {
    setAccessCode("");
    setCodeInput("");
    setReport(null);
    setError("");
    setLoading(false);
  }

  async function load(code) {
    setLoading(true);
    setError("방문 통계를 불러오는 중입니다.");
    try {
      const result = await visitApi.report(code);
      const valid = (row) =>
        Number.isSafeInteger(row.visitors) &&
        Number.isSafeInteger(row.returning) &&
        row.returning >= 0 &&
        row.returning <= row.visitors;
      const item = result.sites?.find((s) => s.site === "note");
      if (
        !item ||
        item.daily?.length !== 30 ||
        !item.daily.every((row) => valid(row) && typeof row.day === "string") ||
        ![1, 7, 30].every((d) => item.periods?.some((row) => row.days === d && valid(row)))
      ) {
        throw new Error("invalid_report");
      }
      setReport(result);
      setAccessCode(code);
      setCodeInput("");
      setError("");
      setActiveBarIndex(null);
    } catch (err) {
      if (err?.message === "denied") {
        lock();
        setError("조회 코드가 맞지 않습니다. 다시 입력해 주세요.");
      } else {
        setError(
          report
            ? "새로고침에 실패했습니다. 이전 조회 결과를 표시합니다."
            : "통계에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  function handleUnlock(event) {
    event.preventDefault();
    const cleaned = codeInput.replace(/[\s-]/g, "").toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(cleaned)) {
      setError("숫자와 영문 a~f로 된 32자리 코드를 입력하세요.");
      return;
    }
    load(cleaned);
  }

  const selected = report?.sites.find((item) => item.site === "note");
  const summary = selected?.periods.find((row) => row.days === days);
  const rows = selected ? selected.daily.slice(-days) : [];
  const peak = Math.max(1, ...rows.map((r) => r.visitors));
  const step = Math.ceil(peak / 4);
  const ticks = Math.ceil(peak / step);
  const currentIdx = activeBarIndex !== null && activeBarIndex < rows.length ? activeBarIndex : rows.length - 1;
  const activeRow = rows[currentIdx];

  return (
    <div className="insights-page">
      <header>
        <div>
          <strong className="brand">
            <img
              className="brand-logo"
              src="/logo-exam-note-white.png"
              alt="EXAM NOTE 정보처리기사 오답노트"
              width="349"
              height="160"
              decoding="async"
            />
            <span className="sr">정처기 오답노트</span>
          </strong>
          <a href="/">← 학습으로 돌아가기</a>
        </div>
      </header>
      <main>
        {!report ? (
          <form className="card insights-login-form" autoComplete="off" onSubmit={handleUnlock}>
            <span className="insights-badge" aria-hidden="true">🔒</span>
            <h1>방문 통계</h1>
            <p className="dim small question-area">운영자용 조회 코드를 입력하세요.</p>
            <div className="fields">
              <label>
                조회 코드
                <input
                  type="password"
                  className="input"
                  autoComplete="off"
                  required
                  placeholder="32자리 코드"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                />
              </label>
              <button type="submit" className="btn primary" disabled={loading}>
                통계 보기
              </button>
            </div>
            {error && <p className="status error" role="alert">{error}</p>}
          </form>
        ) : (
          <section>
            <div className="row between">
              <h1>방문 통계</h1>
              <div className="row">
                <button type="button" className="btn" disabled={loading} onClick={() => load(accessCode)}>
                  새로고침
                </button>
                <button type="button" className="btn" onClick={lock}>
                  잠금
                </button>
              </div>
            </div>
            {error && <p className="status error" role="alert">{error}</p>}

            <div className="row between question-area filters">
              <p className="dim small" aria-live="polite">
                {days === 1 ? report.today : `${rows[0]?.day} ~ ${report.today}`} · 한국 시간
              </p>
              <div className="insights-ranges" role="group" aria-label="조회 기간">
                {[
                  [1, "오늘"],
                  [7, "최근 7일"],
                  [30, "최근 30일"],
                ].map(([d, label]) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={days === d}
                    onClick={() => {
                      setDays(d);
                      setActiveBarIndex(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="insights-numbers" aria-live="polite">
              <div className="card">
                <div className="row between"><h2>순 방문자</h2><span className="insights-badge">●</span></div>
                <strong>{formatNumber(summary.visitors)}</strong>
              </div>
              <div className="card">
                <div className="row between"><h2>재방문자</h2><span className="insights-badge">↺</span></div>
                <strong>{formatNumber(summary.returning)}</strong>
              </div>
              <div className="card">
                <div className="row between"><h2>재방문율</h2><span className="insights-badge">%</span></div>
                <strong>{formatPercent(summary)}</strong>
              </div>
            </div>

            <section className="card">
              <div className="row between">
                <h2>일별 방문 추이</h2>
                <div className="insights-legend">
                  <span>전체 방문자</span>
                  <span>그중 재방문자</span>
                </div>
              </div>
              <div className="insights-chart" role="group" aria-label="일별 방문자 수">
                {Array.from({ length: ticks + 1 }, (_, i) => (
                  <div
                    key={i}
                    className="insights-grid"
                    style={{ bottom: `${(100 * i) / ticks}%` }}
                    aria-hidden="true"
                  >
                    <span>{formatNumber(step * i)}</span>
                  </div>
                ))}
                {rows.map((row, i) => {
                  const totalH = (100 * row.visitors) / (ticks * step);
                  const retH = row.visitors ? (100 * row.returning) / row.visitors : 0;
                  const showTick = rows.length <= 7 || (i % 7 === 0 && i < 28) || i === rows.length - 1;
                  const desc = `${formatDate(row.day)} · 방문자 ${formatNumber(row.visitors)} · 재방문자 ${formatNumber(row.returning)} · 재방문율 ${formatPercent(row)}`;
                  return (
                    <button
                      key={row.day}
                      type="button"
                      className="insights-bar"
                      aria-pressed={i === currentIdx}
                      aria-label={desc}
                      onClick={() => setActiveBarIndex(i)}
                      onMouseEnter={() => setActiveBarIndex(i)}
                      onFocus={() => setActiveBarIndex(i)}
                    >
                      <span className="insights-total" style={{ height: `${totalH}%` }}>
                        <span style={{ height: `${retH}%` }} />
                      </span>
                      <span className="insights-tick">{showTick ? formatDate(row.day) : ""}</span>
                    </button>
                  );
                })}
              </div>
              <p className="insights-point" aria-live="polite">
                {!summary.visitors
                  ? "이 기간에는 집계된 방문이 없습니다."
                  : activeRow
                    ? `${formatDate(activeRow.day)} · 방문자 ${formatNumber(activeRow.visitors)} · 재방문자 ${formatNumber(activeRow.returning)} · 재방문율 ${formatPercent(activeRow)}`
                    : ""}
              </p>
              <details>
                <summary className="question-area">날짜별 수치 보기</summary>
                <table className="insights-table" aria-label="일별 방문 현황">
                  <thead>
                    <tr><th>날짜</th><th>방문자</th><th>재방문자</th><th>재방문율</th></tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((row) => (
                      <tr key={row.day}>
                        <td>{formatDate(row.day)}</td>
                        <td>{formatNumber(row.visitors)}</td>
                        <td>{formatNumber(row.returning)}</td>
                        <td>{formatPercent(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>
          </section>
        )}
      </main>
    </div>
  );
}
