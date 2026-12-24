export const ticksPerBeat = 480;
export const secondsPerTick = (bpm: number) => 60 / bpm / ticksPerBeat;

export type NoteSequence = {
  bpm: number;
  lengthTicks: number;
  notes: readonly {
    pitch: number;
    startTick: number;
    durationTicks: number;
    level: number;
    release?: number; // seconds
    gesture?: {
      kind: "hammer-on" | "pull-off" | "slide" | "bend" | "vibrato";
      semitones: number; // relative to pitch, including after transposition
    };
  }[];
};

export function schedule({ bpm, lengthTicks, notes }: NoteSequence) {
  const tick = secondsPerTick(bpm);
  return {
    duration: lengthTicks * tick,
    events: notes.map(({ startTick, durationTicks, ...voice }) => ({
      ...voice,
      at: startTick * tick,
      end: (startTick + durationTicks) * tick,
    })),
  };
}
export type Schedule = ReturnType<typeof schedule>;
