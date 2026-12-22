import { expect, test } from "vitest";
import { paint, ringing, variations, type Pattern } from "./groove";
import { backup, bar, compile, example, restore } from "./music";
import { schedule } from "./timing";

const idea = (pattern: Pattern) => ({
  ...example(),
  bars: [{ ...bar("Em", "a"), pattern }],
});

test("moving beat 3 to the & of 2 changes only rhythm, including after export", () => {
  const versions = [variations["Four downs"], variations["Push beat 3"]].map(
    (pattern) => {
      const p = idea(pattern);
      const loaded = restore(backup(p));
      expect(loaded).toEqual(p);
      const score = schedule(compile(loaded));
      expect(score.duration).toBe(2.5);
      expect(schedule(compile({ ...loaded, bpm: 80 })).duration).toBe(3);
      return score.events;
    },
  );
  expect(
    versions.map((events) =>
      events.filter((e) => e.pitch === 40).map((e) => e.at),
    ),
  ).toEqual([
    [0, 0.625, 1.25, 1.875],
    [0, 0.625, 0.9375, 1.875],
  ]);
  expect(versions[0].map((e) => e.pitch)).toEqual(
    versions[1].map((e) => e.pitch),
  );
});

test("upstrokes reverse strings, sustain extends attacks, rests cut them and mutes decay quickly", () => {
  let pattern = paint(ringing, 1, "Up");
  pattern = paint(pattern, 3, "Rest");
  pattern = paint(pattern, 4, "Mute");
  pattern = paint(pattern, 0, "Accent");
  const { events, duration } = schedule(compile(idea(pattern), 60, true));
  expect(duration).toBe(2.5);
  expect(events).toHaveLength(18);
  expect(events[0]).toMatchObject({
    pitch: 40,
    at: 0,
    end: 0.3125,
    level: 1.5,
  });
  expect(events.slice(6, 12).map((e) => e.pitch)).toEqual([
    64, 59, 55, 52, 47, 40,
  ]);
  expect(events[6].at).toBe(0.3125);
  expect(events[11].at).toBeCloseTo(0.3725, 10);
  expect(events[11].end).toBeCloseTo(0.9375, 10);
  expect(events[12].at).toBe(1.25);
  expect(events[12].end).toBeCloseTo(1.325, 10);
  expect(events[17].end).toBeLessThan(1.35);
});

test("invalid slot counts, orphan sustains and accented rests cannot enter a backup", () => {
  const rests = paint(ringing, 0, "Rest");
  expect(compile(idea(rests)).notes).toEqual([]);
  for (const pattern of [
    ringing.slice(1),
    [...rests.slice(0, 1), ...ringing.slice(1)],
    [{ stroke: "Rest" as const, accent: true }, ...rests.slice(1)],
  ])
    expect(() => restore(backup(idea(pattern)))).toThrow();
});
