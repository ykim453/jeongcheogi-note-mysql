import test from "node:test";
import assert from "node:assert/strict";
import { recordStudyActivity, studyCalendarDays, studyDayKey, studyEntries, studyMonthTotals } from "../src/lib/studyHistory.js";

test("studyDayKey uses KST midnight boundary", () => {
  // 2026-05-01T14:59:59Z -> 2026-05-01 23:59:59 KST
  assert.equal(studyDayKey(Date.parse("2026-05-01T14:59:59Z")), "2026-05-01");
  // 2026-05-01T15:00:00Z -> 2026-05-02 00:00:00 KST
  assert.equal(studyDayKey(Date.parse("2026-05-01T15:00:00Z")), "2026-05-02");
});

test("deduplicates same question per KST day and computes monthly totals", () => {
  const q = { id: "2022-01:1", title: "2022년 1회", number: 1, subject: 0 };
  const t1 = Date.parse("2026-05-02T01:00:00Z");
  const t2 = Date.parse("2026-05-02T03:00:00Z");
  let history = recordStudyActivity({}, q, { answered: true, reviewed: true, correct: false }, t1);
  history = recordStudyActivity(history, q, { answered: true, reviewed: true, correct: true }, t2);

  const entries = studyEntries(history, "2026-05-02", "reviewed");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].correct, true);
  assert.equal(studyMonthTotals(history, "2026-05").reviewed, 1);
  assert.ok(studyCalendarDays("2026-05").length >= 35);
});
