import { SUBJECTS } from "./catalog.js";

export function parseBank(raw) {
  if (
    !raw ||
    !/^[a-z0-9][a-z0-9-]{0,59}$/.test(raw.exam ?? "") ||
    raw.exam === "sample" ||
    typeof raw.title !== "string" ||
    !raw.title.trim() ||
    raw.title.length > 100 ||
    !Array.isArray(raw.questions) ||
    raw.questions.length < 1 ||
    raw.questions.length > 300
  ) {
    throw new Error("문제 묶음 이름과 가져올 문제를 확인해 주세요.");
  }
  const numbers = new Set();
  return raw.questions.map((row, index) => {
    const subject = SUBJECTS.indexOf(row?.subject);
    if (
      !row ||
      !Number.isInteger(row.number) ||
      row.number < 1 ||
      row.number > 300 ||
      numbers.has(row.number) ||
      subject < 0 ||
      typeof row.stem !== "string" ||
      !row.stem.trim() ||
      row.stem.length > 3500 ||
      !Array.isArray(row.options) ||
      row.options.length !== 4 ||
      row.options.some((value) => typeof value !== "string" || !value.trim() || value.length > 1500) ||
      !Number.isInteger(row.answer) ||
      row.answer < 1 ||
      row.answer > 4 ||
      (row.explanation != null && (typeof row.explanation !== "string" || row.explanation.length > 4000))
    ) {
      throw new Error(`${index + 1}번째 항목의 문항 번호, 과목, 본문, 선택지 4개와 정답 번호를 확인해 주세요.`);
    }
    numbers.add(row.number);
    return {
      id: `${raw.exam}:${row.number}`,
      exam: raw.exam,
      title: raw.title.trim(),
      number: row.number,
      subject,
      stem: row.stem.trim(),
      options: row.options.map((option) => option.trim()),
      answer: row.answer,
      explanation: row.explanation?.trim() || "",
    };
  });
}
