import { expect, test } from "vitest";
import {
  bar,
  backup,
  chordMatches,
  chords,
  compile,
  example,
  frets,
  keys,
  notes,
  openChords,
  parseEntry,
  restore,
  shapeId,
  tabString,
} from "./music";
import { schedule } from "./timing";

test("the original palette keeps its order, IDs and string order", () => {
  expect(openChords).toEqual("Em C G D Am B7 A E Dm Fmaj7".split(" "));
  for (const c of openChords)
    expect(shapeId(c)).toBe(`${c.toLowerCase()}-open`);
  expect(notes("Em")).toEqual([40, 47, 52, 55, 59, 64]);
  expect(notes("D")).toEqual([50, 57, 62, 66]);
  expect(frets("Dmaj7")).toEqual([null, null, 0, 2, 2, 2]);
  expect([0, 1, 2, 3, 4, 5].map(tabString)).toEqual([6, 5, 4, 3, 2, 1]);
});
test("each shape has exactly its chord tones and fits within four frets", () => {
  const roots = "C C# D Eb E F F# G Ab A Bb B".split(" ");
  const intervals = {
    "": [0, 4, 7],
    m: [0, 3, 7],
    7: [0, 4, 7, 10],
    maj7: [0, 4, 7, 11],
    m7: [0, 3, 7, 10],
    sus2: [0, 2, 7],
    sus4: [0, 5, 7],
    5: [0, 7],
    dim: [0, 3, 6],
  };
  expect(chords).toHaveLength(108);
  expect(new Set(chords.map(shapeId)).size).toBe(108);
  for (const [pitch, root] of roots.entries()) {
    for (const [quality, tones] of Object.entries(intervals)) {
      const [symbol] = parseEntry(root + quality);
      expect(symbol).toBe(root + quality);
      expect(new Set(notes(symbol).map((n) => n % 12)), symbol).toEqual(
        new Set(tones.map((offset) => (pitch + offset) % 12)),
      );
      const shape = frets(symbol);
      expect(shape).toHaveLength(6);
      const held = shape.filter((n): n is number => n !== null && n > 0);
      expect(Math.max(...held) - Math.min(...held)).toBeLessThan(4);
    }
  }
});
test("entry and completion normalize enharmonic names without accepting partial symbols", () => {
  expect(parseEntry("dbM7 D♯7 G♭maj7 G#sus4 a♯5")).toEqual([
    "C#m7",
    "Eb7",
    "F#maj7",
    "Absus4",
    "Bb5",
  ]);
  expect(chordMatches(" gbSu ")).toEqual(["F#sus2", "F#sus4"]);
  expect(chordMatches("A♯m")).toEqual(["Bbm", "Bbm7", "Bbmaj7"]);
  expect(chordMatches("Dma")).toEqual(["Dmaj7"]);
  expect(() => parseEntry("Dma")).toThrow("Unsupported chord");
});
test("all shapes round-trip through validated v1 backups", () => {
  for (let i = 0; i < chords.length; i += 16) {
    const p = {
      ...example(),
      bars: chords.slice(i, i + 16).map((c) => bar(c)),
    };
    const file = backup(p);
    expect(restore(file)).toEqual(p);
    delete file.shapes[p.bars[0].shapeId];
    expect(() => restore(file)).toThrow(/Invalid frets/);
  }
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
  expect(() => parseEntry("Em H9 G")).toThrow("Unsupported chord: H9");
  expect(parseEntry("F Fmaj7")).toEqual(["F", "Fmaj7"]);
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
