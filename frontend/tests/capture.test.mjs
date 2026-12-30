import test from "node:test";
import assert from "node:assert/strict";
import { parseCaptureHash, validateCapturedQuestion } from "../src/lib/capture.js";

test("validates gichulkok and comcbt captured questions", () => {
  const sample = {
    provider: "gichulkok",
    examId: "2022-1",
    title: "2022년 1회",
    number: 25,
    subject: 1,
    stem: "소프트웨어 테스트 기법 중 화이트박스 테스트는?",
    options: ["동치 분할", "경계값 분석", "기초 경로 검사", "원인-결과 그래프"],
    answer: 3,
    images: ["https://img.gichulkok.com/img/jeongbo-cheori-gisa/2022-1/25.png"],
  };

  const hash = "#capture=" + encodeURIComponent(JSON.stringify(sample));
  const parsed = parseCaptureHash(hash);
  assert.equal(parsed.id, "gichulkok-2022-1:25");
  assert.equal(parsed.subject, 1);
  assert.equal(parsed.answer, 3);
  assert.equal(parsed.images.length, 1);
});

test("rejects disallowed image hosts in captured payload", () => {
  assert.throws(() =>
    validateCapturedQuestion({
      provider: "comcbt",
      examId: "15337",
      title: "2022년 1회",
      number: 1,
      subject: 0,
      stem: "질문",
      options: ["1", "2", "3", "4"],
      answer: 1,
      images: ["https://evil.example.com/x.png"],
    })
  );
});
