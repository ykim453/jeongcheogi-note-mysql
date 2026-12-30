import test from "node:test";
import assert from "node:assert/strict";
import { readCbtProblemLink, readPastedCbtQuestion } from "../src/lib/cbtPaste.js";

test("parses valid comcbt problem link", () => {
  const q = readCbtProblemLink("www.comcbt.com/cbt/problem/15337/43/");
  assert.equal(q.id, "2022-01:43");
  assert.equal(q.subject, 2);
  assert.equal(q.sourceUrl, "https://www.comcbt.com/cbt/problem/15337/43/");
});

test("parses pasted CBT stem, 4 choices, and copied answer", () => {
  const text = `
다음 중 정규화에 대한 설명으로 옳은 것은?
① 중복을 늘린다
② 이상 현상을 줄인다
③ 성능을 무조건 높인다
④ 인덱스를 제거한다
정답 : ②
`;
  const parsed = readPastedCbtQuestion(text, "");
  assert.equal(parsed.options.length, 4);
  assert.equal(parsed.answer, 2);
});
