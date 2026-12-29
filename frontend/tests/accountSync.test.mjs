import test from "node:test";
import assert from "node:assert/strict";
import { applyCloudSnapshot, emptyNotebook, mergeNotebooks } from "../src/lib/accountSync.js";

test("3-way merge preserves independent edits across devices", () => {
  const base = {
    bank: { "2022-01:1": { id: "2022-01:1", stem: "Q1" } },
    records: { "2022-01:1": { review: "pending", memo: "old", updatedAt: 100 } },
    studyHistory: {},
  };
  const local = {
    ...base,
    records: {
      "2022-01:1": { review: "done", memo: "old", updatedAt: 200 },
    },
  };
  const remote = {
    ...base,
    records: {
      "2022-01:1": { review: "pending", memo: "remote memo", updatedAt: 150 },
      "2022-01:2": { review: "pending", memo: "new remote", updatedAt: 180 },
    },
  };

  const merged = mergeNotebooks(base, local, remote);
  assert.equal(merged.records["2022-01:1"].review, "done");
  assert.equal(merged.records["2022-01:1"].memo, "remote memo");
  assert.equal(merged.records["2022-01:1"].updatedAt, 200);
  assert.equal(merged.records["2022-01:2"].memo, "new remote");
});

test("generation change discards stale local data after cloud reset", () => {
  const local = {
    bank: { "2022-01:1": { id: "2022-01:1" } },
    records: { "2022-01:1": { review: "pending" } },
    studyHistory: {},
  };
  const remoteRow = {
    payload: emptyNotebook(),
    generation: "gen-2",
  };
  const result = applyCloudSnapshot(emptyNotebook(), local, remoteRow, "gen-1");
  assert.deepEqual(result, emptyNotebook());
});
