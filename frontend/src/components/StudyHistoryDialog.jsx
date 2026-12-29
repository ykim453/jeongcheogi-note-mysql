import { useEffect, useState } from "react";
import { SUBJECTS } from "../lib/catalog.js";
import {
  shiftStudyMonth,
  studyCalendarDays,
  studyDayKey,
  studyEntries,
  studyMonthTotals,
} from "../lib/studyHistory.js";
import { Modal } from "./Modal.jsx";

export function StudyHistoryDialog({ open, onClose, studyHistory, findQuestion }) {
  const today = studyDayKey();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(today);
  const [subject, setSubject] = useState("all");
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (open) {
      const nowDay = studyDayKey();
      setSelectedDay(nowDay);
      setMonth(nowDay.slice(0, 7));
      setSubject("all");
      setDetailsOpen(false);
    }
  }, [open]);

  const [year, monthNum] = month.split("-").map(Number);
  const totals = studyMonthTotals(studyHistory, month);
  const days = studyCalendarDays(month);
  const entries = studyEntries(studyHistory, selectedDay, "reviewed");
  const filtered = entries.filter((e) => subject === "all" || e.subject === Number(subject));

  function showMonth(nextMonth) {
    setMonth(nextMonth);
    setSelectedDay(nextMonth === today.slice(0, 7) ? today : `${nextMonth}-01`);
    setSubject("all");
    setDetailsOpen(false);
  }

  return (
    <Modal open={open} onClose={onClose} titleId="study-history-title" className="extra-wide">
      <div className="row between">
        <h2 id="study-history-title">학습 달력</h2>
        <button type="button" className="btn ghost" onClick={onClose}>
          닫기
        </button>
      </div>
      <p className="dim small">날짜별 복습한 문제 수를 한눈에 확인하세요.</p>

      <div className="row between study-month-toolbar">
        <div className="row">
          <button
            type="button"
            className="btn"
            aria-label="이전 달"
            disabled={month <= "1970-01"}
            onClick={() => showMonth(shiftStudyMonth(month, -1))}
          >
            ‹
          </button>
          <h3 aria-live="polite">
            {year}년 {monthNum}월
          </h3>
          <button
            type="button"
            className="btn"
            aria-label="다음 달"
            disabled={month >= "2030-12"}
            onClick={() => showMonth(shiftStudyMonth(month, 1))}
          >
            ›
          </button>
        </div>
        <div className="study-month-totals" aria-live="polite">
          <span>이번 달 복습</span>
          <strong>{totals.reviewed}</strong>
          <small>문제</small>
        </div>
      </div>

      <div className="study-weekdays" aria-hidden="true">
        <span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span>
      </div>

      <div className="study-calendar" role="group" aria-label="날짜별 복습 수">
        {days.map((date, idx) => {
          if (!date) return <span key={`blank-${idx}`} aria-hidden="true" />;
          const count = studyEntries(studyHistory, date, "reviewed").length;
          const num = Number(date.slice(-2));
          const future = date > today;
          return (
            <button
              key={date}
              type="button"
              className={`study-calendar-day ${date === today ? "is-today" : ""} ${count ? "has-activity" : ""}`.trim()}
              aria-label={`${year}년 ${monthNum}월 ${num}일, 복습 ${count}개`}
              aria-pressed={date === selectedDay}
              aria-current={date === today ? "date" : undefined}
              disabled={future}
              onClick={() => {
                setSelectedDay(date);
                setSubject("all");
                setDetailsOpen(true);
              }}
            >
              <span className="study-calendar-number">
                {num}
                {date === today && <span className="study-today-label">오늘</span>}
              </span>
              <span className={`study-calendar-count reviewed ${count ? "has-count" : ""}`.trim()}>
                <span className="study-count-label">복습</span>
                <strong>{future ? "–" : count}</strong>
              </span>
            </button>
          );
        })}
      </div>

      <details
        className="study-history-details"
        open={detailsOpen}
        onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
      >
        <summary>
          <strong>
            {Number(selectedDay.slice(5, 7))}월 {Number(selectedDay.slice(-2))}일
          </strong>
          <span className="study-detail-toggle">문제 목록 ▾</span>
        </summary>

        <div className="row filters subject-filters study-history-subjects" role="group" aria-label="복습 기록 과목">
          {[["all", "전체"], ...SUBJECTS.map((name, i) => [String(i), name])].map(([id, label]) => {
            const count = entries.filter((e) => id === "all" || e.subject === Number(id)).length;
            return (
              <button
                key={id}
                type="button"
                className="btn subject-filter"
                aria-label={`${label}, ${count}문제`}
                aria-pressed={subject === id}
                onClick={() => setSubject(id)}
              >
                <span className="subject-count" aria-hidden="true">{count}</span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="collection question-area study-history-list">
          {filtered.length ? (
            filtered.map((entry) => {
              const q = findQuestion(entry.questionId);
              const result = entry.correct === true ? "정답" : entry.correct === false ? "오답" : "복습함";
              return (
                <article key={entry.questionId} className="study-history-item">
                  <div className="row between">
                    <span className="small dim">
                      {SUBJECTS[entry.subject]} · {entry.title} · {entry.number}번
                    </span>
                    <span className={`state ${entry.correct === false ? "" : "done"}`}>{result}</span>
                  </div>
                  <h3>{q?.stem || `${entry.title} ${entry.number}번`}</h3>
                </article>
              );
            })
          ) : (
            <p className="study-history-empty dim">
              {subject === "all"
                ? "이 날짜에 복습한 문제가 없어요."
                : `이 날짜에 복습한 ${SUBJECTS[Number(subject)]} 문제가 없어요.`}
            </p>
          )}
        </div>
      </details>

      <p className="dim study-calendar-note">
        복습 대기·완료 문제에서 정답 확인을 누르면 기록돼요. 한국 시간 자정 기준, 같은 문제는 하루에 한 번 세고 월 합계는 날짜별 수를 더해요.
      </p>
    </Modal>
  );
}
