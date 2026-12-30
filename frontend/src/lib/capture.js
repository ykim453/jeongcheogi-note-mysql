import { EXAMS, safeQuestionImage } from "./catalog.js";

export function validateCapturedQuestion(raw) {
  if (
    !raw ||
    !["comcbt", "gichulkok"].includes(raw.provider) ||
    typeof raw.examId !== "string" ||
    !Number.isInteger(raw.number) ||
    raw.number < 1 ||
    raw.number > 100 ||
    raw.subject !== Math.floor((raw.number - 1) / 20) ||
    typeof raw.title !== "string" ||
    raw.title.length > 250 ||
    typeof raw.stem !== "string" ||
    !raw.stem.trim() ||
    raw.stem.length > 8000 ||
    !Array.isArray(raw.options) ||
    raw.options.length !== 4 ||
    raw.options.some((value) => typeof value !== "string" || value.length > 6000) ||
    !Number.isInteger(raw.answer) ||
    raw.answer < 1 ||
    raw.answer > 4
  ) {
    throw new Error("문제 내용을 읽지 못했어요. 기출 화면에서 정답을 확인하고 저장 버튼을 다시 눌러 주세요.");
  }

  const isKok = raw.provider === "gichulkok";
  const knownExam = EXAMS.find((exam) => (isKok ? exam.kokRound === raw.examId : exam.ref === Number(raw.examId)));
  if (isKok ? !knownExam : !/^\d{1,10}$/.test(raw.examId)) {
    throw new Error("지원하는 기출 회차가 아니에요.");
  }

  const sanitizeImages = (value) => {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > 12) throw new Error("문제 그림을 확인하지 못했어요.");
    return value.map((src) => {
      const safe = safeQuestionImage(src);
      if (!safe) throw new Error("문제 그림 주소가 올바르지 않아요.");
      return safe;
    });
  };

  const images = sanitizeImages(raw.images);
  const optionImages = [0, 1, 2, 3].map((i) => sanitizeImages(raw.optionImages?.[i]));
  const alts = (value, list) => list.map((_, i) => (typeof value?.[i] === "string" ? value[i].slice(0, 2000) : "문제 그림"));

  if (raw.options.some((value, i) => !value.trim() && !optionImages[i].length)) {
    throw new Error("선택지 내용이 빠져 있어요. 기출 원문에서 다시 저장해 주세요.");
  }

  const exam = isKok ? `gichulkok-${knownExam.kokRound}` : knownExam?.id || `cbt-${raw.examId}`;
  const title =
    knownExam?.title ||
    raw.title
      .replace(/^정보처리기사\s*필기\s*기출문제\s*/, "")
      .replace(/\s*\(정답,?\s*해설\).*$/, "")
      .trim();

  return {
    id: `${exam}:${raw.number}`,
    exam,
    title,
    number: raw.number,
    subject: raw.subject,
    stem: raw.stem.trim(),
    options: raw.options.map((option) => option.trim()),
    answer: raw.answer,
    images,
    optionImages,
    imageAlts: alts(raw.imageAlts, images),
    optionImageAlts: optionImages.map((list, i) => alts(raw.optionImageAlts?.[i], list)),
    provider: raw.provider,
    kind: knownExam?.kind || "past",
    sourceUrl: isKok
      ? `${knownExam.url}/${raw.number}`
      : `https://www.comcbt.com/cbt/problem/${raw.examId}/${raw.number}/`,
    updatedAt: Date.now(),
  };
}

export function parseCaptureHash(hash) {
  if (!hash || !hash.startsWith("#capture=")) return null;
  const encoded = hash.slice(9);
  if (encoded.length > 100000) {
    throw new Error("문제 내용이 너무 길어요.");
  }
  return validateCapturedQuestion(JSON.parse(decodeURIComponent(encoded)));
}
