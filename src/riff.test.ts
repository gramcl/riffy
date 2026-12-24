import { expect, test } from "vitest";
import { backup, example, restore } from "./music";
import {
  compileRiff,
  exampleRiff,
  printTab,
  pushLastAttack,
  repeatBar,
  rest,
  riffSchema,
} from "./riff";
import { schedule } from "./timing";

test("expressive tab survives a backup and repeats as relative pitch moves", () => {
  const riff = exampleRiff();
  riff.tuning = "Open D";
  riff.notes[0].gesture = { kind: "hammer-on", target: 3 };
  riff.notes[0].pick = "soft";
  riff.notes[1].gesture = { kind: "pull-off", target: 0 };
  riff.notes[1].pick = "hard";
  riff.notes[2].gesture = { kind: "slide", target: 14 };
  riff.notes[3].gesture = { kind: "bend", semitones: 2 };
  riff.notes[4].gesture = { kind: "vibrato" };
  const loaded = restore(
    JSON.parse(JSON.stringify(backup({ ...example(), riff }))),
  ).riff!;
  expect(loaded).toEqual(riff);
  const repeated = repeatBar(loaded);
  const { events } = schedule(compileRiff(repeated, 120));
  expect(events.slice(12, 17).map((n) => n.gesture?.semitones)).toEqual([
    3, -2, 12, 2, 0.32,
  ]);
  expect(events[0].level).toBeLessThan(events[2].level);
  expect(events[1].level).toBeGreaterThan(events[2].level);
  const tab = printTab(repeated, 8);
  for (const mark of ["D|0h3s", "2p0!", "2/14", "3b2", "5~"])
    expect(tab).toContain(mark);
  expect(new Set(tab.split("\n").map((row) => row.length)).size).toBe(1);
});

test("invalid dynamics, gestures, directions and fret targets are rejected", () => {
  const riff = exampleRiff();
  for (const patch of [
    { pick: "loud" },
    { gesture: { kind: "hammer-on", target: 1 } },
    { gesture: { kind: "pull-off", target: 3 } },
    { gesture: { kind: "slide", target: 2 } },
    { gesture: { kind: "slide", target: 25 } },
    { gesture: { kind: "slide", target: 0 } },
    { gesture: { kind: "bend", semitones: 4 } },
    { gesture: { kind: "vibrato", target: 2 } },
    { fret: 0, gesture: { kind: "vibrato" } },
  ])
    expect(
      riffSchema.safeParse({ ...riff, notes: [{ ...riff.notes[1], ...patch }] })
        .success,
    ).toBe(false);
});

test("the repeated power chords keep their pitches and bar one through both variations", () => {
  const phrase = repeatBar(exampleRiff());
  const original = structuredClone(phrase);
  const notes = compileRiff(phrase, 96).notes;
  const pitches = [40, 47, 52, 43, 50, 55, 45, 52, 57, 43, 50, 55];
  expect(notes.map((n) => n.pitch)).toEqual([...pitches, ...pitches]);
  expect(
    notes.every(
      (n, i) =>
        n.startTick === 480 * Math.floor(i / 3) && n.durationTicks === 480,
    ),
  ).toBe(true);
  const gap = compileRiff(rest(phrase, 14, 2), 96);
  expect(gap.notes).toEqual(notes.slice(0, 21));
  expect(schedule(gap).duration).toBe(5);
  const pushed = compileRiff(pushLastAttack(phrase)!, 96);
  expect(pushed.notes.slice(0, 12)).toEqual(notes.slice(0, 12));
  expect(pushed.notes.map((n) => n.pitch)).toEqual(notes.map((n) => n.pitch));
  expect(pushed.notes.slice(-3).map((n) => n.startTick)).toEqual([
    3120, 3120, 3120,
  ]);
  expect(phrase).toEqual(original);
});

test("Drop D retunes only string six and the backup retains both editors", () => {
  const riff = exampleRiff();
  expect(compileRiff(riff, 80).notes[0].pitch).toBe(40);
  riff.tuning = "Drop D";
  riff.notes[0].accent = true;
  riff.notes[0].palm = true;
  const p = { ...example(), riff };
  const loaded = restore(JSON.parse(JSON.stringify(backup(p))));
  expect(loaded).toEqual(p);
  expect(loaded.tuning[0]).toBe(40);
  const score = schedule(compileRiff(loaded.riff!, 80));
  expect(score.duration).toBe(6);
  expect(score.events.slice(0, 3).map((n) => n.pitch)).toEqual([38, 47, 52]);
  expect(score.events[0]).toMatchObject({ level: 1.5, at: 0, end: 0.12 });
  expect(score.events[1].end).toBe(0.75);
});

test("a rest stops ringing strings and malformed tab never restores", () => {
  const riff = exampleRiff();
  expect(
    rest(riff, 1)
      .notes.slice(0, 3)
      .map((n) => n.length),
  ).toEqual([1, 1, 1]);
  for (const patch of [
    { length: 0 },
    { length: 3 },
    { step: 15 },
    { fret: 25 },
    { string: 6 },
    { step: 1.5 },
  ]) {
    const bad = structuredClone(riff);
    Object.assign(bad.notes[0], patch);
    expect(() => restore(backup({ ...example(), riff: bad }))).toThrow();
  }
  expect(pushLastAttack(exampleRiff())).toBeUndefined();
});
