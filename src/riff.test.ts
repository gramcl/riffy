import { expect, test } from "vitest";
import { backup, example, restore } from "./music";
import {
  compileRiff,
  exampleRiff,
  pushLastAttack,
  repeatBar,
  rest,
} from "./riff";
import { schedule } from "./timing";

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
