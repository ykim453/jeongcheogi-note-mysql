const STUDY_DAY_MS = 86_400_000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

export function studyDayKey(now = Date.now()) {
  return new Date(now + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

export function studyDayDelay(now = Date.now()) {
  return STUDY_DAY_MS - ((now + SEOUL_OFFSET_MS) % STUDY_DAY_MS);
}

export function shiftStudyDay(day, amount) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * STUDY_DAY_MS).toISOString().slice(0, 10);
}

export function shiftStudyMonth(month, amount) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

export function studyCalendarDays(month) {
  const first = `${month}-01`;
  const offset = new Date(`${first}T00:00:00Z`).getUTCDay();
  const days = Number(shiftStudyDay(`${shiftStudyMonth(month, 1)}-01`, -1).slice(-2));
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
    const number = index - offset + 1;
    return number > 0 && number <= days ? `${month}-${String(number).padStart(2, "0")}` : null;
  });
}

export function studyMonthTotals(history, month) {
  return Object.entries(history ?? {}).reduce(
    (total, [day, activity]) => {
      if (day.startsWith(`${month}-`)) {
        total.answered += Object.keys(activity.answered ?? {}).length;
        total.reviewed += Object.keys(activity.reviewed ?? {}).length;
      }
      return total;
    },
    { answered: 0, reviewed: 0 }
  );
}

export function studyEntries(history, day, kind) {
  return Object.values(history?.[day]?.[kind] ?? {}).sort((a, b) => b.answeredAt - a.answeredAt);
}

export function recordStudyActivity(history = {}, question, activity, now = Date.now()) {
  if (!question) return history ?? {};
  const day = studyDayKey(now);
  const previous = history?.[day] ?? {};
  const next = { ...previous };
  const entry = {
    questionId: question.id,
    title: question.title,
    number: question.number,
    subject: question.subject,
    answeredAt: now,
    correct: activity.correct ?? null,
  };
  for (const kind of ["answered", "reviewed"]) {
    if (activity[kind]) next[kind] = { ...previous[kind], [question.id]: entry };
  }
  return { ...history, [day]: next };
}
