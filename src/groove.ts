import { z } from "zod";

export const strokes = ["Down", "Up", "Mute", "Rest", "Sustain"] as const;
export type Stroke = (typeof strokes)[number];
export const patternSchema = z
  .array(
    z.object({
      stroke: z.enum(strokes),
      accent: z.boolean(),
    }),
  )
  .length(8)
  .refine(
    (pattern) =>
      pattern.every(({ stroke, accent }, i) => {
        if (stroke === "Rest") return !accent;
        if (stroke !== "Sustain") return true;
        const previous = pattern[i - 1]?.stroke;
        return (
          !accent && !!previous && previous !== "Rest" && previous !== "Mute"
        );
      }),
    "Invalid sustain or accent",
  );
export type Pattern = z.infer<typeof patternSchema>;

function pattern(...steps: Stroke[]): Pattern {
  return steps.map((stroke) => ({ stroke, accent: false }));
}
export const ringing = pattern(
  "Down",
  "Sustain",
  "Sustain",
  "Sustain",
  "Sustain",
  "Sustain",
  "Sustain",
  "Sustain",
);
export const variations = {
  "Four downs": pattern(
    "Down",
    "Sustain",
    "Down",
    "Sustain",
    "Down",
    "Sustain",
    "Down",
    "Sustain",
  ),
  "Push beat 3": pattern(
    "Down",
    "Sustain",
    "Down",
    "Down",
    "Sustain",
    "Sustain",
    "Down",
    "Sustain",
  ),
  "Muted chops": pattern(
    "Down",
    "Rest",
    "Mute",
    "Up",
    "Rest",
    "Up",
    "Mute",
    "Up",
  ),
};

export function paint(
  pattern: Pattern,
  index: number,
  tool: Stroke | "Accent",
) {
  const next = pattern.slice();
  const slot = next[index];
  if (tool === "Accent") {
    if (slot.stroke === "Rest" || slot.stroke === "Sustain") return pattern;
    next[index] = { ...slot, accent: !slot.accent };
  } else {
    next[index] = {
      stroke: tool,
      accent: tool !== "Rest" && tool !== "Sustain" && slot.accent,
    };
    if (tool === "Rest" || tool === "Mute") {
      for (let i = index + 1; next[i]?.stroke === "Sustain"; i++)
        next[i] = { stroke: "Rest", accent: false };
    }
  }
  return patternSchema.safeParse(next).success ? next : pattern;
}
