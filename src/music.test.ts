import { expect, test } from "vitest";
import {
  bar,
  backup,
  chords,
  compile,
  example,
  keys,
  notes,
  parseEntry,
  restore,
  tabString,
} from "./music";
import { schedule } from "./timing";

test("open shapes include only and all chord tones, in string order", () => {
  expect(notes("Em")).toEqual([40, 47, 52, 55, 59, 64]);
  expect(notes("D")).toEqual([50, 57, 62, 66]);
  expect([0, 1, 2, 3, 4, 5].map(tabString)).toEqual([6, 5, 4, 3, 2, 1]);
  const tones = {
    Em: [4, 7, 11],
    C: [0, 4, 7],
    G: [7, 11, 2],
    D: [2, 6, 9],
    Am: [9, 0, 4],
    B7: [11, 3, 6, 9],
    A: [9, 1, 4],
    E: [4, 8, 11],
    Dm: [2, 5, 9],
    Fmaj7: [5, 9, 0, 4],
  };
  for (const c of chords)
    expect(new Set(notes(c).map((n) => n % 12))).toEqual(new Set(tones[c]));
});
test("absolute starts over 20 ten-second loops", () => {
  const p = example();
  p.bars.push(bar("D"));
  const { duration, events } = schedule(compile(p));
  const starts = [...new Set(events.map((e) => e.at))];
  for (let i = 0; i < 20; i++)
    expect(starts.map((at) => i * duration + at)).toEqual(
      [0, 2.5, 5, 7.5].map((t) => 10 * i + t),
    );
});
test("ambiguous keys and non-diatonic endings", () => {
  const p = example();
  expect(keys({ ...p, bars: [bar("C")] }).length).toBeGreaterThan(1);
  expect(keys(p)).toEqual(expect.arrayContaining(["G major", "E minor"]));
  p.bars.push(bar("B7"));
  expect(keys(p)).toEqual([]);
  expect(() => parseEntry("Em F G")).toThrow("Unsupported chord: F");
  expect(parseEntry("Fmaj7")).toEqual(["Fmaj7"]);
});
test("rejects corrupt scores, changed frets and invalid timing", () => {
  const p = example();
  const file = backup(p);
  expect(() => compile({ ...p, bpm: 0 })).toThrow(/40/);
  expect(() =>
    compile({ ...p, bars: [{ ...bar("C"), shapeId: "bad" }] }),
  ).toThrow(/shape ID/);
  expect(() => restore({ ...file, schemaVersion: 2 })).toThrow(/version/);
  for (const fret of [25, -1, 0.5, 3]) {
    file.shapes["em-open"][0] = fret;
    expect(() => restore(file)).toThrow();
  }
});
