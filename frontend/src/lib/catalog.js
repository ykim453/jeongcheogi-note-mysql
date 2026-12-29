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

export const EXAMPLES = [
  [
    0,
    "한 클래스에 서로 관련 없는 책임이 모여 있다. 변경의 영향을 줄이려면 어떤 방향으로 설계하는 것이 적절한가?",
    [
      "클래스 밖에서 내부 상태를 직접 변경한다.",
      "함께 변경되는 책임을 한곳에 모으고 다른 책임은 분리한다.",
      "모든 클래스가 같은 전역 변수에 의존하도록 한다.",
      "클래스 사이의 의존 관계를 가능한 한 많이 만든다.",
    ],
    2,
    "응집도는 한 모듈 내부의 책임이 얼마나 밀접하게 관련되는지 나타냅니다. 관련 책임을 모으면 응집도가 높아지고 변경 대상을 찾기 쉬워집니다.",
  ],
  [
    1,
    "새 기능을 추가한 뒤 기존 로그인 기능이 이전처럼 동작하는지 확인한다. 이때 수행하는 테스트는?",
    ["부하 테스트", "수용 테스트", "회귀 테스트", "설치 테스트"],
    3,
    "회귀 테스트는 변경이 기존 동작에 의도하지 않은 영향을 주었는지 확인합니다.",
  ],
  [
    2,
    "수강 테이블의 기본 키가 (학생 번호, 과목 번호)일 때, 과목명이 과목 번호만으로 결정된다. 이 상황에서 제거해야 할 종속은?",
    ["부분 함수 종속", "이행 함수 종속", "조인 종속", "다치 종속"],
    1,
    "기본 키가 복합 키인 상황에서 비키 속성이 키의 일부에만 의존하면 부분 함수 종속입니다. 제2정규형을 만족하려면 이를 제거해야 합니다.",
  ],
  [
    3,
    "다음 의사 코드의 실행 결과에서 total 값은?\ntotal = 0\nfor n in [1, 2, 3, 4]:\n    if n % 2 == 0:\n        total = total + n",
    ["3", "4", "5", "6"],
    4,
    "2로 나눈 나머지가 0인 값은 2와 4입니다. 두 수의 합은 6입니다.",
  ],
  [
    4,
    "서비스 중단 후 허용할 수 있는 최대 데이터 손실을 30분으로 정했다. 이 목표를 가리키는 용어는?",
    ["RTO", "RPO", "MTBF", "SLA"],
    2,
    "RPO는 어느 시점의 데이터까지 복구해야 하는지에 대한 목표입니다. RTO는 서비스를 복구하기까지 허용되는 시간 목표입니다.",
  ],
].map(([subject, stem, options, answer, explanation], i) => ({
  id: `sample:${i + 1}`,
  exam: "sample",
  title: "샘플 연습",
  number: i + 1,
  subject,
  stem,
  options,
  answer,
  explanation,
}));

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
