import {
  bar,
  barTicks,
  clipTicks,
  compile,
  parseEntry,
  type Clip,
  type Project,
  type Section,
  type Song,
} from "./music";
import { compileRiff } from "./riff";
import type { NoteSequence } from "./timing";

const id = () => crypto.randomUUID();
export function snapshot(
  clip:
    | { kind: "chords"; bars: Project["bars"] }
    | { kind: "riff"; riff: NonNullable<Project["riff"]> },
): Clip {
  return clip.kind === "riff"
    ? { ...clip, id: id(), riff: structuredClone(clip.riff) }
    : { ...clip, id: id(), bars: clip.bars.map((b) => ({ ...b, id: id() })) };
}
export function section(
  name: string,
  clip: Clip,
  intensity: Section["intensity"] = "Medium",
): Section {
  return {
    id: id(),
    name,
    notes: "",
    intensity,
    clips: [clip],
    placements: [{ clipId: clip.id, trackId: "guitar", startTick: 0 }],
    lengthTicks: clipTicks(clip),
  };
}
export function occurrence(s: Section) {
  return { id: id(), sectionId: s.id };
}
export function exampleSong(): Song {
  function part(name: string, text: string, level: Section["intensity"]) {
    return section(
      name,
      { kind: "chords", id: id(), bars: parseEntry(text).map((c) => bar(c)) },
      level,
    );
  }
  const intro = part("Intro", "Em C G D", "Low"),
    verse = part("Verse", "Em C G D Em C G D", "Medium"),
    chorus = part("Chorus", "G D Em C G D C D", "High"),
    outro = part("Outro", "Em C D Em", "Low");
  return {
    sections: [intro, verse, chorus, outro],
    order: [intro, verse, chorus, verse, chorus, outro].map(occurrence),
  };
}
export function timeline(song: Song) {
  let start = 0;
  return song.order.map(({ id, sectionId }, index) => {
    const section = song.sections.find((s) => s.id === sectionId)!;
    const first = start + 1;
    start += section.lengthTicks / barTicks;
    return { id, section, index, first, last: start };
  });
}
export function independent(old: Section): Section {
  const clips = old.clips.map(snapshot);
  return {
    ...old,
    id: id(),
    name: `${old.name.slice(0, 45)} copy`,
    clips,
    placements: old.placements.map((p) => ({
      ...p,
      clipId: clips[old.clips.findIndex((c) => c.id === p.clipId)].id,
    })),
  };
}
export function detach(song: Song, index: number): Song {
  const copy = independent(timeline(song)[index].section);
  return {
    ...song,
    sections: [...song.sections, copy],
    order: song.order.map((o, i) => (i === index ? occurrence(copy) : o)),
  };
}
export function placed(s: Section) {
  return s.placements.map((p) => ({
    ...p,
    clip: s.clips.find((c) => c.id === p.clipId)!,
  }));
}
export function compileSong(p: Project, strum = 0): NoteSequence {
  const rows = timeline(p.song!);
  return {
    bpm: p.bpm,
    lengthTicks: rows.at(-1)!.last * barTicks,
    notes: rows.flatMap(({ section, first }) =>
      placed(section).flatMap(({ clip, startTick }) => {
        const sequence =
          clip.kind === "riff"
            ? compileRiff(clip.riff, p.bpm)
            : compile({ ...p, song: undefined, bars: clip.bars }, strum);
        return sequence.notes.map((n) => ({
          ...n,
          startTick: (first - 1) * barTicks + startTick + n.startTick,
        }));
      }),
    ),
  };
}
