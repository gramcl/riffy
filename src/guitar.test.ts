import { expect, test } from "vitest";
import { compile, example, bar } from "./music";
import { strokes } from "./guitar";

test("strum starts on the beat, skips muted strings and never stretches the bar", () => {
  const score = compile({ ...example(), bars: [bar("Em"), bar("D")] });
  const hits = strokes(score, 60, false);
  expect(hits.map((h) => Math.round(h.at * 1000))).toEqual([
    0, 12, 24, 36, 48, 60, 2500, 2512, 2524, 2536,
  ]);
  expect(hits.slice(6).map((h) => h.pitch)).toEqual([50, 57, 62, 66]);
  expect(strokes(score, 0, false).map((h) => h.at)).toEqual([
    0, 0, 0, 0, 0, 0, 2.5, 2.5, 2.5, 2.5,
  ]);
});
test("open G and high E ring through Em to C, low E damps and fretted notes release", () => {
  const score = compile(example());
  const hits = strokes(score, 60, false);
  expect(hits.slice(0, 6).map((h) => h.end)).toEqual([
    2.5, 2.5, 2.5, 2.72, 2.5, 2.72,
  ]);
  expect(hits[0].release).toBeLessThan(hits[1].release);
  expect(Math.max(...hits.map((h) => h.end))).toBe(7.5);
  expect(
    strokes(score, 60, true).find((h) => h.pitch === 55 && h.at >= 5)?.end,
  ).toBeCloseTo(7.72);
});
