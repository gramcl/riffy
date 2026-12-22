import { z } from "zod";
import { patternSchema, ringing } from "./groove.ts";
import { riffSchema, tuning } from "./riff.ts";
import { secondsPerTick, ticksPerBeat, type NoteSequence } from "./timing.ts";

const catalogue = {
  Em: [0, 2, 2, 0, 0, 0],
  C: [null, 3, 2, 0, 1, 0],
  G: [3, 2, 0, 0, 0, 3],
  D: [null, null, 0, 2, 3, 2],
  Am: [null, 0, 2, 2, 1, 0],
  B7: [null, 2, 1, 2, 0, 2],
  A: [null, 0, 2, 2, 2, 0],
  E: [0, 2, 2, 1, 0, 0],
  Dm: [null, null, 0, 2, 3, 1],
  Fmaj7: [null, null, 3, 2, 1, 0],
};
export type Chord = keyof typeof catalogue;
export const chords = Object.keys(catalogue) as Chord[];
export { tuning };
export const shapeId = (symbol: Chord) => `${symbol.toLowerCase()}-open`;
export const frets = (symbol: Chord) => [...catalogue[symbol]];
export const tabString = (index: number) => 6 - index;
function voices(shape: (number | null)[], tuning: number[]) {
  return shape.flatMap((fret, string) =>
    fret === null ? [] : [{ fret, string, pitch: tuning[string] + fret }],
  );
}
export const notes = (symbol: Chord) =>
  voices(frets(symbol), tuning).map((v) => v.pitch);
const id = z.string().min(1);
const barSchema = z
  .object({
    id,
    symbol: z.enum(chords),
    shapeId: id,
    pattern: patternSchema.optional(),
  })
  .refine(
    (b) => b.shapeId === shapeId(b.symbol),
    "Unknown or mismatched shape ID",
  );
export const projectSchema = z.object({
  schemaVersion: z.literal(1, { error: "Unsupported project version" }),
  id,
  title: z.string().trim().min(1).max(100),
  revision: z.int().positive(),
  bpm: z.int().min(40).max(200),
  meter: z.tuple([z.literal(4), z.literal(4)]),
  riff: riffSchema.optional(),
  tuning: z
    .array(z.int())
    .refine((v) => v.join() === tuning.join(), "Expected standard tuning"),
  bars: z
    .array(barSchema)
    .max(16)
    .refine(
      (b) => new Set(b.map((x) => x.id)).size === b.length,
      "Duplicate bar IDs",
    ),
});
export type Project = z.infer<typeof projectSchema>;
export function bar(symbol: Chord, id: string = crypto.randomUUID()) {
  return { id, symbol, shapeId: shapeId(symbol) };
}
export function fresh(): Project {
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    title: "Untitled idea",
    revision: 1,
    bpm: 96,
    meter: [4, 4],
    tuning,
    bars: [],
  };
}
export function example(): Project {
  return {
    ...fresh(),
    id: "demo",
    title: "Find an ending",
    bars: [bar("Em", "a"), bar("C", "b"), bar("G", "c")],
  };
}
export function backup(p: Project) {
  return {
    ...p,
    catalogueVersion: 1,
    shapes: Object.fromEntries(p.bars.map((b) => [b.shapeId, frets(b.symbol)])),
  };
}
const fileSchema = projectSchema.safeExtend({
  catalogueVersion: z.literal(1),
  shapes: z.record(id, z.array(z.int().min(0).max(24).nullable()).length(6)),
});
export function restore(data: unknown) {
  const file = fileSchema.parse(data);
  for (const b of file.bars)
    if (
      JSON.stringify(file.shapes[b.shapeId]) !== JSON.stringify(frets(b.symbol))
    )
      throw Error(`Invalid frets for ${b.symbol}`);
  return projectSchema.parse(file);
}
export function parseEntry(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .map((token) => {
      const chord = chords.find((c) => c.toLowerCase() === token.toLowerCase());
      if (!chord)
        throw Error(
          `Unsupported chord: ${token}. Choose a chord from the palette.`,
        );
      return chord;
    });
}
export function compile(p: Project, strum = 0, loop = false): NoteSequence {
  const { bars, bpm, tuning, meter } = projectSchema.parse(p);
  const barTicks = meter[0] * ticksPerBeat;
  // Strum spread and ringing are physical times, independent of tempo.
  const tick = secondsPerTick(bpm);
  const shapes = bars.map((b) => frets(b.symbol));
  return {
    bpm,
    lengthTicks: bars.length * barTicks,
    notes: shapes.flatMap((shape, index) => {
      const next = shapes[index + 1] ?? (loop ? shapes[0] : undefined);
      const pattern = bars[index].pattern ?? ringing;
      const nextBar = bars[index + 1] ?? (loop ? bars[0] : undefined);
      const strings = voices(shape, tuning);
      const eighth = ticksPerBeat / 2;
      return pattern.flatMap(({ stroke, accent }, slot) => {
        if (stroke === "Rest" || stroke === "Sustain") return [];
        let end = slot + 1;
        while (pattern[end]?.stroke === "Sustain") end++;
        const muted = stroke === "Mute";
        const ordered = stroke === "Up" ? strings.slice().reverse() : strings;
        return ordered.map(({ fret, string, pitch }, attack) => {
          const delay =
            (attack * (muted ? Math.min(strum, 24) : strum)) / 5000 / tick;
          const rings =
            !bars[index].pattern &&
            !nextBar?.pattern &&
            fret === 0 &&
            next?.[string] === 0;
          return {
            pitch,
            startTick: index * barTicks + slot * eighth + delay,
            durationTicks: muted
              ? 0.075 / tick
              : (end - slot) * eighth - delay + (rings ? 0.22 / tick : 0),
            release: muted
              ? 0.065
              : rings
                ? 0.22
                : next?.[string] === null
                  ? 0.035
                  : 0.085,
            level:
              (accent ? 1.5 : 1) *
              (1 - string * 0.035) *
              (1 + 0.04 * Math.sin(index * 7 + string * 3)),
          };
        });
      });
    }),
  };
}
export function keys(p: Pick<Project, "bars">) {
  return keysForPitches(p.bars.flatMap((b) => notes(b.symbol)));
}
export function keysForPitches(pitches: readonly number[]) {
  if (!pitches.length) return [];
  const tones = new Set(pitches.map((n) => n % 12));
  const names = "C D♭ D E♭ E F F♯ G A♭ A B♭ B".split(" ");
  return names.flatMap((name, i) => {
    const scale = [0, 2, 4, 5, 7, 9, 11].map((n) => (i + n) % 12);
    return [...tones].every((t) => scale.includes(t))
      ? [
          `${name} major`,
          `${["A", "B♭", "B", "C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯"][i]} minor`,
        ]
      : [];
  });
}
