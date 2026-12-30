import { useMemo, useState } from "react";
import { EXAMS, examHasAnsweredQuestion } from "../lib/catalog.js";
import { studyBookmarkletHref } from "../lib/bookmarklet.js";

const YEARS = ["all", "2026", "2025", "2024", "2023", "2022", "2021", "2020"];

export function LibraryView({
  data,
  onOpenCbtPaste,
  onOpenImport,
  onOpenRecord,
  onStartSample,
}) {
  const [yearFilter, setYearFilter] = useState("all");
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const filteredExams = useMemo(
    () => EXAMS.filter((exam) => yearFilter === "all" || exam.year === Number(yearFilter)),
    [yearFilter]
  );

  const bookmarkletUrl = useMemo(
    () => studyBookmarkletHref(window.location.origin),
    []
  );

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarkletUrl);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <section>
      <div className="row between subhead">
        <h2>2020~2026년 회차별 문제</h2>
        <div className="row">
          <button type="button" className="btn" onClick={onStartSample}>
            샘플 5문항 풀기
          </button>
          <button type="button" className="btn" onClick={() => onOpenRecord("")}>
            기출 오답 추가
          </button>
          <button type="button" className="btn" onClick={onOpenCbtPaste}>
            CBT 문제 추가
          </button>
          <button type="button" className="btn primary" onClick={onOpenImport}>
            문제 파일 가져오기
          </button>
        </div>
      </div>

      <section className="card bookmarklet-box">
        <div className="row between">
          <div>
            <h3>기출 원문에서 바로 오답 저장</h3>
            <p className="dim small">
              아래 버튼을 브라우저 즐겨찾기 모음으로 끌어다 놓거나 브라우저 확장을 사용하면, 기출콕·CBT 문제 화면에서 바로 오답노트에 저장할 수 있어요.
            </p>
          </div>
          <div className="row">
            <a
              className="btn primary bookmarklet-link"
              href={bookmarkletUrl}
              onClick={(e) => e.preventDefault()}
            >
              기출 오답 저장 (즐겨찾기)
            </a>
            <button type="button" className="btn" onClick={copyBookmarklet}>
              {copiedBookmarklet ? "주소 복사됨" : "북마클릿 주소 복사"}
            </button>
          </div>
        </div>
      </section>

      <p className="source-note">
        2022년 3회부터는 복원문제입니다. 해당 회차에 수록된 문제는 원문 사이트에서 확인하세요.
      </p>

      <div className="row filters" aria-label="기출 연도">
        {YEARS.map((year) => (
          <button
            key={year}
            type="button"
            className="btn"
            aria-pressed={yearFilter === year}
            onClick={() => setYearFilter(year)}
          >
            {year === "all" ? "전체" : `${year}년`}
          </button>
        ))}
      </div>

      <p className="small dim strip" role="status">
        {filteredExams.length}개 회차
      </p>

      <div className="library">
        {filteredExams.map((exam) => {
          const answered = examHasAnsweredQuestion(exam, data.bank, data.records);
          return (
            <article
              key={exam.kokRound}
              className={`card exam-card ${answered ? "has-answered" : ""}`.trim()}
              aria-label={`${exam.title}${answered ? ", 풀이 기록 있음" : ""}`}
            >
              <div className="row between">
                <h3>{exam.title}</h3>
                <span className={`source-badge ${exam.kind === "reconstructed" ? "reconstructed" : ""}`}>
                  {exam.kind === "reconstructed" ? "복원문제" : "공개 기출"}
                </span>
              </div>
              <p className="dim small">기출콕{exam.cbtUrl ? " · 전자문제집 CBT" : ""}</p>
              <div className="row">
                <a className="btn primary" href={exam.url} target="_blank" rel="noopener noreferrer">
                  기출콕에서 풀기
                </a>
                {exam.cbtUrl && (
                  <a className="btn" href={exam.cbtUrl} target="_blank" rel="noopener noreferrer">
                    CBT에서 풀기
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
