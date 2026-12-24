import type { NoteSequence } from "./timing";

// Fret numbers stay relative to the capo. Only the sounding pitches move.
export function withCapo(sequence: NoteSequence, capo = 0): NoteSequence {
  if (!capo) return sequence;
  return {
    ...sequence,
    notes: sequence.notes.map((note) => ({
      ...note,
      pitch: note.pitch + capo,
    })),
  };
}
