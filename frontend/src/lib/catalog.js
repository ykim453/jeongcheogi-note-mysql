export const SUBJECTS = [
  "소프트웨어 설계",
  "소프트웨어 개발",
  "데이터베이스 구축",
  "프로그래밍 언어 활용",
  "정보시스템 구축 관리",
];

export const EXAMS = [
  ["2026-3", "2026년 3회", "08.07"],
  ["2026-2", "2026년 2회", "05.09"],
  ["2026-1", "2026년 1회", "01.30"],
  ["2025-3", "2025년 3회", "08.09"],
  ["2025-2", "2025년 2회", "05.10"],
  ["2025-1", "2025년 1회", "02.07"],
  ["2024-3", "2024년 3회", "07.05"],
  ["2024-2", "2024년 2회", "05.09"],
  ["2024-1", "2024년 1회", "02.15"],
  ["2023-3", "2023년 3회", "07.08"],
  ["2023-2", "2023년 2회", "05.13"],
  ["2023-1", "2023년 1회", "02.13"],
  ["2022-3", "2022년 3회", "07.02"],
  ["2022-2", "2022년 2회", "04.24", 15502],
  ["2022-1", "2022년 1회", "03.05", 15337],
  ["2021-3", "2021년 3회", "08.14", 15039],
  ["2021-2", "2021년 2회", "05.15", 14400],
  ["2021-1", "2021년 1회", "03.07", 14107],
  ["2020-4", "2020년 4회", "09.26", 13370],
  ["2020-3", "2020년 3회", "08.22", 13178],
  ["2020-1", "2020년 1·2회 통합", "06.06", 12564],
].map(([kokRound, title, date, ref]) => {
  const [year, round] = kokRound.split("-").map(Number);
  return {
    id: kokRound === "2020-1" ? "2020-12" : `${year}-${String(round).padStart(2, "0")}`,
    year,
    kokRound,
    title,
    date,
    ref: ref ?? null,
    kind: year > 2022 || (year === 2022 && round === 3) ? "reconstructed" : "past",
    url: `https://gichulkok.com/jeongbo-cheori-gisa/${kokRound}`,
    cbtUrl: ref ? `https://www.comcbt.com/cbt/page/${ref}/` : null,
  };
});

export const EXAMPLES = [];

export function safeQuestionImage(value) {
  if (typeof value !== "string" || value.length > 2000) return "";
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port || url.hash) return "";
    const allowed =
      (url.origin === "https://img.comcbt.com" && url.pathname.startsWith("/cbt/data/")) ||
      (url.origin === "https://img.gichulkok.com" && url.pathname.startsWith("/img/jeongbo-cheori-gisa/"));
    return allowed ? url.href : "";
  } catch {
    return "";
  }
}

export function safeSourceUrl(value) {
  if (typeof value !== "string") return "";
  return /^https:\/\/www\.comcbt\.com\/cbt\/(?:page|exam|problem)\/\d+\/(?:\d+\/)?$/.test(value) ||
    /^https:\/\/gichulkok\.com\/jeongbo-cheori-gisa\/202[0-6]-[1-4](?:\/\d{1,3})?\/?$/.test(value)
    ? value
    : "";
}

export function isGraded(question) {
  return question?.options?.length === 4 && Number.isInteger(question.answer);
}

export function examLink(id) {
  const exam = EXAMS.find((e) => e.id === id || `gichulkok-${e.kokRound}` === id);
  return id?.startsWith("gichulkok-") ? exam?.url : exam?.cbtUrl || exam?.url;
}

export function examHasAnsweredQuestion(exam, bank, records) {
  return Object.values(bank || {}).some(
    (q) =>
      (q.exam === exam.id || q.exam === `gichulkok-${exam.kokRound}`) &&
      records?.[q.id]?.answered === true &&
      !records[q.id].removedAt
  );
}
