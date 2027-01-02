import test from "node:test";
import assert from "node:assert/strict";
import { track, consensus, format } from "../src/core.ts";
const obs = (text, confidence = 0.92, box = [0, 0, 0.4, 0.3]) => ({
  text,
  confidence,
  box,
  score: 0.9,
});
test("consensus uses multiple frames and keeps the strongest supporting frame", () => {
  const tracks = [];
  track(tracks, [obs("TN10AB1234", 0.96)], 0);
  track(tracks, [obs("TN10AB123", 0.83)], 0.3);
  track(tracks, [obs("TN10AB1234", 0.9)], 0.6);
  assert.equal(tracks.length, 1);
  const c = consensus(tracks[0]);
  assert.equal(c.text, "TN10AB1234");
  assert.equal(c.best.confidence, 0.96);
  assert.equal(c.status, "Review");
});
test("no merging across cuts, parallel lanes, or gaps", () => {
  const t = [];
  track(
    t,
    [obs("MH12RN9876"), obs("MH12RN9876", 0.9, [0.55, 0, 0.92, 0.3])],
    0,
  );
  assert.equal(t.length, 2);
  track(t, [obs("MH12RN9876")], 0.3, 0.3);
  track(t, [obs("MH12RN9876")], 3);
  assert.equal(t.length, 4);
});
test("bounded replay and corrections preserve original evidence", () => {
  const t = [];
  for (let i = 0; i < 50; i++) track(t, [obs("TN10AB1234")], i * 0.1);
  assert.equal(t[0].reads.length, 16);
  t[0].edit = "KA01MG5566";
  assert.equal(consensus(t[0]).raw, "TN10AB1234");
  assert.equal(consensus(t[0]).text, "KA01MG5566");
  assert.equal(format("23BH1234AA"), "BH pattern");
  assert.equal(format("ABC"), "Check format");
});
import { suppressFragments } from "../src/core.ts";
test("partial insets need matching full evidence and overlapping boxes", () => {
  const left = obs("KA01AB", 0.92, [0.1, 0.3, 0.6, 0.6]);
  const right = obs("AB1234", 0.91, [0.35, 0.3, 0.9, 0.6]);
  const whole = obs("KA01AB1234");
  assert.deepEqual(suppressFragments([left, right]), [left, right]);
  assert.deepEqual(suppressFragments([left, right, whole]), [whole]);
  assert.equal(
    suppressFragments([left, { ...right, box: [0.7, 0.3, 0.9, 0.6] }, whole])
      .length,
    3,
  );
});
