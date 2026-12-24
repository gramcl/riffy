import { z } from "zod";
import { patternSchema, ringing } from "./groove.ts";
import { riffSchema, tuning } from "./riff.ts";
import { secondsPerTick, ticksPerBeat, type NoteSequence } from "./timing.ts";

const roots = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;
const qualities = [
  "",
  "m",
  "7",
  "maj7",
  "m7",
  "sus2",
  "sus4",
  "5",
  "dim",
] as const;
type Root = (typeof roots)[number];
type Quality = (typeof qualities)[number];
export type Chord = `${Root}${Quality}`;
export const chords = roots.flatMap((root) =>
  qualities.map((quality): Chord => `${root}${quality}`),
);
const palette = {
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
export const openChords = Object.keys(palette) as Chord[];
const openShapes: Partial<Record<Chord, (number | null)[]>> = {
  ...palette,
  Dmaj7: [null, null, 0, 2, 2, 2],
};
export { tuning };
export const shapeId = (symbol: Chord) =>
  `${symbol.toLowerCase()}-${openShapes[symbol] ? "open" : "movable"}`;

// Movable shapes relative to the bass fret, low E to high E. Use the
// D-string sus2 form instead of stretching four frets from a low E bass.
const forms: Record<Quality, [(number | null)[], (number | null)[]]> = {
  "": [
    [0, 2, 2, 1, 0, 0],
    [null, 0, 2, 2, 2, 0],
  ],
  m: [
    [0, 2, 2, 0, 0, 0],
    [null, 0, 2, 2, 1, 0],
  ],
  "7": [
    [0, 2, 0, 1, 0, 0],
    [null, 0, 2, 0, 2, 0],
  ],
  maj7: [
    [0, null, 1, 1, 0, null],
    [null, 0, 2, 1, 2, 0],
  ],
  m7: [
    [0, 2, 0, 0, 0, 0],
    [null, 0, 2, 0, 1, 0],
  ],
  sus2: [
    [null, null, 2, 4, 5, 2],
    [null, 0, 2, 2, 0, 0],
  ],
  sus4: [
    [0, 2, 2, 2, 0, 0],
    [null, 0, 2, 2, 3, 0],
  ],
  "5": [
    [0, 2, 2, null, null, null],
    [null, 0, 2, 2, null, null],
  ],
  dim: [
    [0, 1, 2, 0, null, null],
    [null, 0, 1, 2, 1, null],
  ],
};
export function chordParts(symbol: Chord) {
  const length = symbol[1] === "#" || symbol[1] === "b" ? 2 : 1;
  return {
    root: roots.indexOf(symbol.slice(0, length) as Root),
    quality: symbol.slice(length) as Quality,
  };
}
export function frets(symbol: Chord) {
  const open = openShapes[symbol];
  if (open) return [...open];
  const { root, quality } = chordParts(symbol);
  // F through A use the low E family, Bb through E the A family.
  const lowE = root > 4 && root <= 9;
  const bass = lowE ? root - 4 : (root + 3) % 12;
  return forms[quality][lowE ? 0 : 1].map((f) =>
    f === null ? null : bass + f,
  );
}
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
const progression = z
  .array(barSchema)
  .max(16)
  .refine(
    (b) => new Set(b.map((x) => x.id)).size === b.length,
    "Duplicate bar IDs",
  );
export const barTicks = 4 * ticksPerBeat;
export const intensities = ["Low", "Medium", "High"] as const;
export const clipSchema = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("chords"), bars: progression.min(1) }),
  z.object({ id, kind: z.literal("riff"), riff: riffSchema }),
]);
export type Clip = z.infer<typeof clipSchema>;
export const clipTicks = (clip: Clip) =>
  clip.kind === "riff" ? clip.riff.lengthTicks : clip.bars.length * barTicks;
const sectionSchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(50),
    notes: z.string().max(500),
    intensity: z.enum(intensities),
    lengthTicks: z.int().positive().multipleOf(barTicks),
    clips: z.array(clipSchema).min(1).max(32),
    placements: z
      .array(
        z.object({
          clipId: id,
          trackId: z.literal("guitar"),
          startTick: z.int().nonnegative().multipleOf(barTicks),
        }),
      )
      .min(1)
      .max(32),
  })
  .refine((s) => {
    const clips = new Map(s.clips.map((c) => [c.id, c]));
    let end = 0;
    return (
      clips.size === s.clips.length &&
      new Set(s.placements.map((p) => p.clipId)).size === clips.size &&
      s.placements.every((p) => {
        const clip = clips.get(p.clipId);
        if (!clip || p.startTick < end) return false;
        end = p.startTick + clipTicks(clip);
        return end <= s.lengthTicks;
      })
    );
  }, "Invalid or overlapping guitar placements");
export const maxSongBars = 128;
const lane = z.array(z.boolean()).length(8);
const bandSchema = z.object({
  bass: lane,
  kick: lane,
  snare: lane,
  hat: lane,
  movement: z.enum(["fifth", "octave", "boogie"]).optional(),
  shuffleDrums: z.boolean().optional(),
});
export type Band = z.infer<typeof bandSchema>;
const songSchema = z
  .object({
    band: bandSchema.optional(),
    sections: z.array(sectionSchema).min(1).max(maxSongBars),
    order: z
      .array(z.object({ id, sectionId: id }))
      .min(1)
      .max(maxSongBars),
  })
  .refine(({ sections, order }) => {
    const lengths = new Map(sections.map((s) => [s.id, s.lengthTicks]));
    return (
      lengths.size === sections.length &&
      new Set(order.map((o) => o.id)).size === order.length &&
      new Set(order.map((o) => o.sectionId)).size === lengths.size &&
      order.reduce(
        (sum, o) => sum + (lengths.get(o.sectionId) ?? Infinity),
        0,
      ) <=
        maxSongBars * barTicks
    );
  }, "Invalid song order or song too long");
export type Song = z.infer<typeof songSchema>;
export type Section = z.infer<typeof sectionSchema>;
export const projectSchema = z.object({
  schemaVersion: z.literal(1, { error: "Unsupported project version" }),
  id,
  title: z.string().trim().min(1).max(100),
  revision: z.int().positive(),
  capo: z.int().min(0).max(12).optional(),
  bpm: z.int().min(40).max(200),
  meter: z.tuple([z.literal(4), z.literal(4)]),
  riff: riffSchema.optional(),
  tuning: z
    .array(z.int())
    .refine((v) => v.join() === tuning.join(), "Expected standard tuning"),
  bars: progression,
  song: songSchema.optional(),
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
function allBars(p: Project) {
  return p.bars.concat(
    p.song?.sections.flatMap((s) =>
      s.clips.flatMap((c) => (c.kind === "chords" ? c.bars : [])),
    ) ?? [],
  );
}
export function backup(p: Project) {
  return {
    ...p,
    catalogueVersion: 1,
    shapes: Object.fromEntries(
      allBars(p).map((b) => [b.shapeId, frets(b.symbol)]),
    ),
  };
}
const fileSchema = projectSchema.safeExtend({
  catalogueVersion: z.literal(1),
  shapes: z.record(id, z.array(z.int().min(0).max(24).nullable()).length(6)),
});
export function restore(data: unknown) {
  const file = fileSchema.parse(data);
  for (const b of allBars(file))
    if (
      JSON.stringify(file.shapes[b.shapeId]) !== JSON.stringify(frets(b.symbol))
    )
      throw Error(`Invalid frets for ${b.symbol}`);
  return projectSchema.parse(file);
}
const aliases: Record<string, Root> = {
  db: "C#",
  "d#": "Eb",
  gb: "F#",
  "g#": "Ab",
  "a#": "Bb",
  "b#": "C",
  cb: "B",
  "e#": "F",
  fb: "E",
};
function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replaceAll("♯", "#")
    .replaceAll("♭", "b")
    .replace(
      /^[a-g][b#](?![b#])/,
      (root) => aliases[root]?.toLowerCase() ?? root,
    );
}
export function chordMatches(prefix: string): Chord[] {
  const start = normalize(prefix);
  return chords
    .filter((c) => c.toLowerCase().startsWith(start))
    .sort((a, b) => a.length - b.length);
}
export function parseEntry(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .map((token) => {
      const name = normalize(token);
      const chord = chords.find((c) => c.toLowerCase() === name);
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
              (stroke === "Up" ? 0.84 : 1) *
              (slot % 2 ? 0.94 : 1) *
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
