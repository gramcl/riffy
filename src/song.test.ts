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
import { backbeat, bassStyles, drumStyles, compileBand } from "./band";

test("rock accents and independent blues shuffles stay inside the bar", () => {
  const part = section("Verse", {
    kind: "chords",
    id: "a",
    bars: [bar("E7"), bar("A7")],
  });
  const song = { sections: [part], order: [occurrence(part)] };
  const groove = (bass: string, drums = bass) =>
    compileBand(song, { ...bassStyles[bass], ...drumStyles[drums] }, 96);
  const grunge = groove("Grunge");
  expect(
    grunge.hits.filter((h) => h.lane === "snare").map((h) => h.tick),
  ).toEqual([960, 2880]);
  expect(grunge.bass.slice(0, 3).map((n) => n.tick)).toEqual([0, 720, 1200]);
  const heavy = groove("Heavy rock");
  expect(heavy.bass.slice(0, 6).map((n) => n.tick)).toEqual([
    0, 240, 720, 960, 1200, 1680,
  ]);
  expect(
    heavy.hits.filter((h) => h.lane === "kick").map((h) => h.tick),
  ).toEqual(heavy.bass.map((n) => n.tick));
  const blues = groove("Blues");
  expect(blues.bass.slice(0, 9).map((n) => n.tick)).toEqual([
    0, 320, 480, 800, 960, 1280, 1440, 1760, 1920,
  ]);
  expect(blues.bass.slice(0, 9).map((n) => n.pitch)).toEqual([
    28, 28, 35, 35, 37, 37, 35, 35, 33,
  ]);
  expect(blues.hits.filter((h) => h.lane === "hat").map((h) => h.tick)).toEqual(
    blues.bass.map((n) => n.tick),
  );
  expect(groove("Heavy rock", "Blues").bass).toEqual(heavy.bass);
  expect(groove("Blues", "Heavy rock").hits).toEqual(heavy.hits);
});

test("bass intervals follow each chord while the drum groove stays independent", () => {
  const part = section("Verse", {
    kind: "chords",
    id: "a",
    bars: [bar("Em"), bar("Cdim")],
  });
  const band = { ...bassStyles["Root & fifth"], ...drumStyles["Half-time"] };
  const song = restore(
    backup({
      ...fresh(),
      song: { sections: [part], order: [occurrence(part)], band },
    }),
  ).song!;
  const { bass, hits } = compileBand(song, song.band!, 96);
  expect(bass.map((n) => n.pitch)).toEqual([28, 35, 36, 42]);
  expect(hits.filter((h) => h.lane === "snare").map((h) => h.tick)).toEqual([
    960, 2880,
  ]);
  const bounce = compileBand(
    song,
    { ...band, ...bassStyles["Octave bounce"] },
    96,
  );
  expect(bounce.bass.map((n) => n.pitch)).toEqual([
    28, 40, 40, 28, 40, 40, 36, 48, 48, 36, 48, 48,
  ]);
  expect(bounce.hits).toEqual(hits);
});

test("the band follows edited roots, placement rests and repeats without changing guitar notes", () => {
  const verse = section("Verse", {
    kind: "chords",
    id: "a",
    bars: [bar("F#m"), bar("Bb7")],
  });
  verse.placements[0].startTick = 1920;
  verse.lengthTicks = 5760;
  const project = {
    ...fresh(),
    song: { sections: [verse], order: [occurrence(verse), occurrence(verse)] },
  };
  const original = compileSong(project, 70);
  const saved = restore(
    backup({ ...project, song: { ...project.song, band: backbeat } }),
  );
  expect(compileSong(saved, 70)).toEqual(original);
  const song = saved.song!;
  const { bass, hits } = compileBand(song, song.band!, 96);
  expect(bass.map((n) => [n.tick, n.pitch])).toEqual([
    [1920, 30],
    [2880, 30],
    [3840, 34],
    [4800, 34],
    [7680, 30],
    [8640, 30],
    [9600, 34],
    [10560, 34],
  ]);
  expect(hits.filter((h) => h.lane === "snare").map((h) => h.tick)).toEqual([
    2400, 3360, 4320, 5280, 8160, 9120, 10080, 11040,
  ]);
  delete song.band;
  expect(compileSong(saved, 70)).toEqual(original);
  const clip = song.sections[0].clips[0];
  if (clip.kind !== "chords") throw Error();
  clip.bars[1] = bar("Cmaj7");
  expect(compileBand(song, backbeat, 120).bass[6].pitch).toBe(36);
});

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
