import { z } from "zod";
import { clipSchema, projectSchema } from "./music";
import { levels } from "./teacher";

export const librarySchema = z.array(
  z.object({
    clip: clipSchema,
    name: z.string().trim().min(1).max(50),
    bpm: projectSchema.shape.bpm,
    tags: z.string(),
    technique: z.string(),
    key: z.string(),
  }),
);
export type Idea = z.infer<typeof librarySchema>[number];
export const stages = ["Encountered", "Practising", "Comfortable"] as const;
export const playerSchema = z.object({
  openOnly: z.boolean(),
  level: z.enum(levels),
  progress: z.record(z.string(), z.enum(stages)),
  lessons: z.array(
    z.object({
      date: z.number(),
      concept: z.string(),
      progression: z.string(),
      advice: z.string(),
    }),
  ),
});
export type Player = z.infer<typeof playerSchema>;
export const defaultPlayer: Player = {
  openOnly: false,
  level: "Guide",
  progress: {},
  lessons: [],
};
