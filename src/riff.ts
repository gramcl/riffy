import { z } from "zod";
import { ticksPerBeat, secondsPerTick, type NoteSequence } from "./timing.ts";

export const tuning = [40, 45, 50, 55, 59, 64];
const eighth = ticksPerBeat / 2;
const noteSchema = z.object({
  string: z.int().min(0).max(5),
  fret: z.int().min(0).max(24),
  step: z.int().min(0).max(15),
  length: z.int().min(1).max(8),
  accent: z.boolean(),
  palm: z.boolean(),
});
export type TabNote = z.infer<typeof noteSchema>;
export const riffSchema = z.object({
  tuning: z.enum(["Standard", "Drop D"]),
  lengthTicks: z.literal(16 * eighth),
  notes: z
    .array(noteSchema)
    .max(96)
    .refine((notes) => {
      const occupied = new Set<number>();
      for (const note of notes) {
        if ((note.step % 8) + note.length > 8) return false;
        for (let i = 0; i < note.length; i++) {
          const cell = note.string * 16 + note.step + i;
          if (occupied.has(cell)) return false;
          occupied.add(cell);
        }
      }
      return true;
    }, "Notes must fit the bar without overlapping on the same string."),
});
export type Riff = z.infer<typeof riffSchema>;
export const emptyRiff: Riff = {
  tuning: "Standard",
  lengthTicks: 16 * eighth,
  notes: [],
};

export function exampleRiff(): Riff {
  return {
    ...emptyRiff,
    notes: [0, 3, 5, 3].flatMap((root, i) =>
      [root, root + 2, root + 2].map((fret, string) => ({
        step: i * 2,
        string,
        fret,
        length: 2,
        accent: false,
        palm: false,
      })),
    ),
  };
}

export function compileRiff(riff: Riff, bpm: number): NoteSequence {
  const { notes, tuning: name, lengthTicks } = riffSchema.parse(riff);
  const mutedTicks = 0.12 / secondsPerTick(bpm);
  return {
    bpm,
    lengthTicks,
    notes: notes
      .sort((a, b) => a.step - b.step || a.string - b.string)
      .map((n) => ({
        pitch:
          (name === "Drop D" && n.string === 0 ? 38 : tuning[n.string]) +
          n.fret,
        startTick: n.step * eighth,
        durationTicks: n.palm
          ? Math.min(mutedTicks, n.length * eighth)
          : n.length * eighth,
        release: n.palm ? 0.105 : 0.045,
        level: n.accent ? 1.5 : 1,
      })),
  };
}

export function repeatBar(riff: Riff): Riff {
  const first = riff.notes.filter((n) => n.step < 8);
  return {
    ...riff,
    notes: [...first, ...first.map((n) => ({ ...n, step: n.step + 8 }))],
  };
}

// Truncate notes already ringing at the rest, even if they began on another beat.
export function rest(riff: Riff, step: number, length = 1): Riff {
  return {
    ...riff,
    notes: riff.notes
      .filter((n) => n.step < step || n.step >= step + length)
      .map((n) =>
        n.step < step && n.step + n.length > step
          ? { ...n, length: step - n.step }
          : n,
      ),
  };
}

export function pushLastAttack(riff: Riff): Riff | undefined {
  const last = Math.max(...riff.notes.map((n) => n.step));
  if (last <= 8 || riff.notes.some((n) => n.step === last - 1)) return;
  return {
    ...riff,
    notes: riff.notes.map((n) => {
      if (n.step === last)
        return { ...n, step: last - 1, length: n.length + 1 };
      if (
        n.step + n.length === last &&
        riff.notes.some(
          (other) => other.step === last && other.string === n.string,
        )
      )
        return { ...n, length: n.length - 1 };
      return n;
    }),
  };
}
