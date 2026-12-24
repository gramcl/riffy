import { z } from "zod";
import { ticksPerBeat, secondsPerTick, type NoteSequence } from "./timing.ts";

export const tuning = [40, 45, 50, 55, 59, 64];
export const tunings = {
  Standard: tuning,
  "Drop D": [38, 45, 50, 55, 59, 64],
  "Half step down": [39, 44, 49, 54, 58, 63],
  "D standard": [38, 43, 48, 53, 57, 62],
  "Drop C": [36, 43, 48, 53, 57, 62],
  "Open G": [38, 43, 50, 55, 59, 62],
  "Open D": [38, 45, 50, 54, 57, 62],
  DADGAD: [38, 45, 50, 55, 57, 62],
};
export function stringNames(name: keyof typeof tunings) {
  const names = "C C♯ D E♭ E F F♯ G A♭ A B♭ B".split(" ");
  return tunings[name].map((pitch, i) => {
    const label = names[pitch % 12];
    return i === 5 ? label.toLowerCase() : label;
  });
}

const eighth = ticksPerBeat / 2;
const fret = z.int().min(0).max(24);
const noteSchema = z
  .object({
    string: z.int().min(0).max(5),
    fret,
    step: z.int().min(0).max(15),
    length: z.int().min(1).max(8),
    accent: z.boolean(),
    palm: z.boolean(),
    pick: z.enum(["soft", "hard"]).optional(),
    gesture: z
      .discriminatedUnion("kind", [
        z.strictObject({
          kind: z.enum(["hammer-on", "pull-off", "slide"]),
          target: fret,
        }),
        z.strictObject({
          kind: z.literal("bend"),
          semitones: z.literal([1, 2]),
        }),
        z.strictObject({ kind: z.literal("vibrato") }),
      ])
      .optional(),
  })
  .refine(({ fret, gesture }) => {
    if (!gesture) return true;
    switch (gesture.kind) {
      case "hammer-on":
        return gesture.target > fret;
      case "pull-off":
        return gesture.target < fret;
      case "slide":
        return fret > 0 && gesture.target > 0 && gesture.target !== fret;
      default:
        return fret > 0;
    }
  }, "Choose a playable gesture for this fret.");
export type TabNote = z.infer<typeof noteSchema>;

export function tabMark({ gesture, pick }: TabNote) {
  const dynamic = pick === "soft" ? "s" : pick === "hard" ? "!" : "";
  if (!gesture) return dynamic;
  if (gesture.kind === "vibrato") return `~${dynamic}`;
  if (gesture.kind === "bend") return `b${gesture.semitones}${dynamic}`;
  const symbol = { "hammer-on": "h", "pull-off": "p", slide: "/" };
  return `${symbol[gesture.kind]}${gesture.target}${dynamic}`;
}

export function printTab(riff: Riff, offset: number) {
  const names = stringNames(riff.tuning);
  const rows = names.map(() => Array<string>(8).fill("---"));
  const widths = Array<number>(8).fill(4);
  for (const n of riff.notes) {
    const i = n.step - offset;
    if (i < 0 || i >= 8) continue;
    const cells = rows[n.string];
    cells[i] =
      `${n.accent ? ">" : ""}${n.fret}${tabMark(n)}${n.palm ? "m" : ""}`.padEnd(
        3,
        "-",
      );
    widths[i] = Math.max(widths[i], cells[i].length);
    cells.fill("~~~", i + 1, i + n.length);
  }
  const width = Math.max(...names.map((s) => s.length));
  return rows
    .map(
      (cells, i) =>
        `${names[i].padStart(width)}|${cells.map((c, j) => c.padEnd(widths[j])).join("")}|`,
    )
    .reverse()
    .join("\n");
}

export const riffSchema = z.object({
  tuning: z.enum(Object.keys(tunings) as (keyof typeof tunings)[]),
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
        pitch: tunings[name][n.string] + n.fret,
        ...(n.gesture && {
          gesture: {
            kind: n.gesture.kind,
            semitones:
              n.gesture.kind === "vibrato"
                ? 0.32
                : n.gesture.kind === "bend"
                  ? n.gesture.semitones
                  : n.gesture.target - n.fret,
          },
        }),
        startTick: n.step * eighth,
        durationTicks: n.palm
          ? Math.min(mutedTicks, n.length * eighth)
          : n.length * eighth,
        release: n.palm ? 0.105 : 0.045,
        level:
          (n.accent ? 1.5 : 1) *
          (n.pick === "soft" ? 0.55 : n.pick === "hard" ? 1.35 : 1),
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
