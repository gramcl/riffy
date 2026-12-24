import { z } from "zod";
import {
  chordParts,
  chords,
  frets,
  keys,
  notes,
  openChords,
  projectSchema,
  shapeId,
  tuning,
  type Chord,
  type Project,
} from "./music.ts";

export const levels = ["Hint", "Guide", "Show me"] as const;
export const limits = [
  "All shapes",
  "Up to 3 fingers",
  "Up to 2 fingers",
] as const;
// Keep the original palette order as the tie-breaker for equal scores.
const teachingOrder = [...new Set([...openChords, ...chords])];
const shapes = teachingOrder.map(shapeId);
const known = z.enum(shapes);
const context = projectSchema.pick({
  id: true,
  revision: true,
  bpm: true,
  bars: true,
});
export const requestSchema = context
  .extend({
    available: z.array(known).max(shapes.length),
    level: z.enum(levels),
    limit: z.enum(limits),
    question: z.string().trim().max(400),
    chosen: known.optional(),
  })
  .strict()
  .refine((r) => r.bars.length > 0 && r.bars.length < 16);
export type Turn = z.infer<typeof requestSchema>;
export function turn(
  { id, revision, bars, bpm }: Project,
  level: Turn["level"],
  limit: Turn["limit"],
  question: string,
  chosen?: string,
  openOnly = false,
): Turn {
  return {
    id,
    revision,
    bars,
    bpm,
    level,
    limit,
    question,
    available: openOnly ? shapes.filter((id) => id.endsWith("-open")) : shapes,
    chosen,
  };
}

const pitchNames = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const pitch = (n: number) => pitchNames[n % 12];
const tones = (c: Chord) => [...new Set(notes(c).map(pitch))];
const stringNames = ["low E", "A", "D", "G", "B", "high E"];
const position = (n: number) => (n === 0 ? "open" : `at fret ${n}`);

function movement(from: Chord, to: Chord) {
  const destination = frets(to);
  const tonic = pitch(chordParts(to).root);
  const moves = frets(from).flatMap((a, i) => {
    const b = destination[i];
    if (a === null || b === null) return [];
    const step = Math.abs(a - b);
    const start = pitch(tuning[i] + a),
      finish = pitch(tuning[i] + b);
    const priority =
      step === 1 && finish === tonic ? 0 : a === 0 && b === 0 ? 1 : step || 4;
    return [{ priority, i, step, start, finish, a, b }];
  });
  if (!moves.length)
    return {
      listenFor: "Can you hear the change in register on the return?",
      explanation: `${from} and ${to} use different sets of strings, with none ringing through both shapes.`,
      tryOnGuitar: `Pick the lowest sounding string of ${from}, then the lowest of ${to}.`,
    };
  const { i, step, start, finish, a, b } = moves.sort(
    (x, y) => x.priority - y.priority || y.i - x.i,
  )[0];
  const string = stringNames[i] + " string";
  return step
    ? {
        listenFor: `Follow the ${string}. Can you hear it move ${b > a ? "up" : "down"} on the return?`,
        explanation: `${start} moves ${b > a ? "up" : "down"} ${step === 1 ? "one fret" : `${step} frets`} to ${finish} as ${from} returns to ${to}.${step === 1 && finish === tonic ? " That small step can make the first chord feel like home." : ""}`,
        tryOnGuitar: `Pick the ${string} ${position(a)}, then ${position(b)}.`,
      }
    : {
        listenFor: `Can you hear the ${string} stay steady as the chord changes?`,
        explanation: `${from} and ${to} share ${start}. This common tone can hold the two shapes together.`,
        tryOnGuitar: `Keep the ${string} ${position(a)} and let it ring through both shapes.`,
      };
}

export function endings(r: Turn) {
  const home = r.bars[0].symbol,
    last = r.bars.at(-1)!.symbol;
  const compatible = keys(r);
  const homeChord = chordParts(home);
  const homeTones = tones(home);
  const minor = (quality: string) => quality === "m" || quality === "m7";
  const max = [6, 3, 2][limits.indexOf(r.limit)];
  const intent = /tension|strong|pull|resolve/i.test(r.question)
    ? "Pull"
    : /contrast|different|surprise/i.test(r.question)
      ? "Contrast"
      : "Familiar";
  const pool = teachingOrder
    .flatMap((symbol) => {
      const candidateId = shapeId(symbol);
      const fingers = frets(symbol).filter((f) => f !== null && f > 0).length;
      if (
        !r.available.includes(candidateId) ||
        fingers > max ||
        symbol === last ||
        symbol === home
      )
        return [];
      const { root, quality } = chordParts(symbol);
      const distance = (root - homeChord.root + 12) % 12;
      const inKey = keys({
        bars: [...r.bars, { id: "next", symbol, shapeId: candidateId }],
      }).some((k) => compatible.includes(k));
      const role =
        distance === 7 && (quality === "" || quality === "7")
          ? "Pull"
          : minor(quality) !== minor(homeChord.quality) && inKey
            ? "Familiar"
            : "Contrast";
      const candidateTones = tones(symbol);
      const shared = candidateTones.filter((t) => homeTones.includes(t));
      const score =
        (openChords.includes(symbol) ? 1 : 0) +
        (inKey ? 4 : 0) +
        (distance === 10 || distance === 5 ? 4 : 0) +
        (quality === "7" && role === "Pull" ? 6 : 0) -
        (r.bars.some((b) => b.symbol === symbol) ? 5 : 0) -
        fingers * 0.2;
      return [
        {
          symbol,
          candidateId,
          role,
          score,
          fingers,
          tones: candidateTones,
          shared,
          ...movement(symbol, home),
        },
      ];
    })
    .sort((a, b) => b.score - a.score);
  const first = [...new Set([intent, "Familiar", "Contrast", "Pull"])].flatMap(
    (role) => pool.filter((c) => c.role === role).slice(0, 1),
  );
  return [...first, ...pool.filter((c) => !first.includes(c))];
}

export const selection = z.object({
  choices: z
    .array(
      z.object({ candidateId: known, cue: z.string().trim().min(1).max(240) }),
    )
    .max(3),
});
const reply = z
  .object({
    projectId: z.string(),
    baseRevision: z.int(),
    afterBarId: z.string(),
    source: z.enum(["Local", "Mock", "AI"]),
    ...selection.shape,
  })
  .strict();
export type Reply = z.infer<typeof reply>;
export function validate(r: Turn, value: unknown) {
  const result = reply.parse(value);
  const pool = endings(r);
  const ids = result.choices.map((c) => c.candidateId);
  if (
    result.projectId !== r.id ||
    result.baseRevision !== r.revision ||
    result.afterBarId !== r.bars.at(-1)?.id ||
    ids.length !== (r.level === "Hint" ? 0 : Math.min(3, pool.length)) ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !pool.some((c) => c.candidateId === id)) ||
    (r.chosen && ids[0] !== r.chosen)
  )
    throw Error("Invalid or stale lesson");
  return result;
}
export function lesson(
  r: Turn,
  source: Reply["source"] = "Local",
  answer?: unknown,
): Reply {
  const pool = endings(r);
  const ranked = r.chosen
    ? pool.sort(
        (a, b) =>
          Number(b.candidateId === r.chosen) -
          Number(a.candidateId === r.chosen),
      )
    : pool;
  const choices =
    answer === undefined
      ? ranked.slice(0, r.level === "Hint" ? 0 : 3).map((c) => ({
          candidateId: c.candidateId,
          cue:
            r.chosen === c.candidateId
              ? `Play just the last change twice. ${c.listenFor}`
              : c.listenFor,
        }))
      : selection.parse(answer).choices;
  return validate(r, {
    projectId: r.id,
    baseRevision: r.revision,
    afterBarId: r.bars.at(-1)!.id,
    source,
    choices,
  });
}
export function resolve(p: Project, answer: Reply, candidateId: string) {
  if (
    p.id !== answer.projectId ||
    p.revision !== answer.baseRevision ||
    p.bars.at(-1)?.id !== answer.afterBarId ||
    p.bars.length >= 16 ||
    !answer.choices.some((c) => c.candidateId === candidateId)
  )
    return;
  return chords.find((c) => shapeId(c) === candidateId);
}
