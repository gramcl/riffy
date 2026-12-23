import { expect, test } from "vitest";
import { backup, bar, fresh, restore } from "./music";
import { exampleRiff } from "./riff";
import {
  compileSong,
  detach,
  exampleSong,
  occurrence,
  section,
  timeline,
} from "./song";
import { schedule } from "./timing";

test("each bar of the 40-bar song has one complete attack, including all five boundaries", () => {
  const p = { ...fresh(), song: exampleSong() };
  const { duration, events } = schedule(compileSong(p));
  expect(duration).toBe(100);
  const sizes = [6, 5, 6, 4],
    chorus = [6, 4, 6, 5, 6, 4, 5, 4];
  const counts = [
    ...sizes,
    ...sizes,
    ...sizes,
    ...chorus,
    ...sizes,
    ...sizes,
    ...chorus,
    6,
    5,
    4,
    6,
  ];
  expect(events.map((e) => e.at)).toEqual(
    counts.flatMap((n, i) => Array(n).fill(i * 2.5)),
  );
  const copy = detach(p.song, 4);
  const rows = timeline(copy);
  expect(rows[2].section.id).not.toBe(rows[4].section.id);
  expect(rows[2].section.clips[0].id).not.toBe(rows[4].section.clips[0].id);
  expect(compileSong(restore(backup({ ...p, song: copy })))).toEqual(
    compileSong(p),
  );
});

test("a rest before a riff and a trailing silent bar survive linked playback and backup validation", () => {
  const s = section("Break", { kind: "chords", id: "a", bars: [bar("D")] });
  s.clips.push({ kind: "riff", id: "b", riff: exampleRiff() });
  s.placements.push({ clipId: "b", trackId: "guitar", startTick: 3840 });
  s.lengthTicks = 9600;
  const file = backup({
    ...fresh(),
    song: { sections: [s], order: [occurrence(s), occurrence(s)] },
  });
  const { duration, events } = schedule(compileSong(restore(file)));
  expect(duration).toBe(25);
  expect([...new Set(events.map((e) => e.at))]).toEqual([
    0, 5, 5.625, 6.25, 6.875, 12.5, 17.5, 18.125, 18.75, 19.375,
  ]);
  expect(() => restore({ ...file, shapes: {} })).toThrow();
  s.placements[1].startTick = 0;
  expect(() => restore(file)).toThrow();
  s.placements[1].startTick = 3840;
  s.placements[1].clipId = "missing";
  expect(() => restore(file)).toThrow();
  s.placements[1].clipId = "b";
  file.song!.order[0].sectionId = "missing";
  expect(() => restore(file)).toThrow();
});
