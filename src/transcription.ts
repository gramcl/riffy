import { emptyRiff, tunings, type Riff } from "./riff.ts";

export type Detection = {
  pitch: number;
  onset: number;
  duration: number;
  confident: boolean;
};

// YIN: prefer the first periodic match over equally good multiples of the period.
function estimate(samples: Float32Array, rate: number) {
  const limit = Math.ceil(rate / 63); // include low C2 (65.4 Hz) in Drop C
  const size = Math.min(samples.length - limit, Math.round(rate * 0.045));
  if (size < rate * 0.025) return;
  const difference = new Float64Array(limit + 1);
  let total = 0;
  for (let lag = 1; lag <= limit; lag++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += (samples[i] - samples[i + lag]) ** 2;
    total += sum;
    difference[lag] = total ? (sum * lag) / total : 1;
  }
  for (let lag = Math.floor(rate / 1400); lag < limit; lag++) {
    const a = difference[lag - 1],
      b = difference[lag],
      c = difference[lag + 1];
    if (b >= 0.24 || b >= a || b > c) continue;
    const period = lag + (a - c) / (2 * (a + c - 2 * b));
    const midi = 69 + 12 * Math.log2(rate / (440 * period));
    const pitch = Math.round(midi);
    return { pitch, confident: b < 0.1 && Math.abs(midi - pitch) < 0.3 };
  }
}

// A pick adds a brief burst of high frequencies even when the previous
// string is still ringing. Compare both energy and brightness with the tail.
function rises(levels: number[], i: number) {
  const previous = (levels[i - 3] + levels[i - 2] + levels[i - 1]) / 3;
  return levels[i] > previous * 1.85;
}

// Ignore the pick transient. Vote across windows so a strong harmonic
// or a few milliseconds of fret noise can't decide the whole pitch.
function trackPitch(
  samples: Float32Array,
  rate: number,
  hop: number,
  start: number,
  end: number,
  notes: Detection[],
) {
  if (end - start < 7) return;
  const frames = [];
  for (let i = start + 2; i + 4 <= end; i += 3) {
    frames.push(estimate(samples.subarray(i * hop, end * hop), rate));
  }
  const votes = new Map<number, number>();
  let pitch = 0,
    onset = start;
  function emit(until: number) {
    const score = votes.get(pitch) ?? 0;
    if (score < 2) return;
    notes.push({
      pitch,
      confident: score >= 4 && votes.size === 1,
      onset: (onset * hop) / rate,
      duration: ((until - onset) * hop) / rate,
    });
  }
  for (const [i, note] of frames.entries()) {
    if (!note) continue;
    const at = start + 2 + 3 * i;
    // Soft transitions may change pitch without a volume spike. Require
    // three consecutive matches to distinguish them from a brief wobble.
    if (
      at - onset >= 14 &&
      note.pitch !== pitch &&
      frames[i - 1]?.pitch !== note.pitch &&
      frames[i + 1]?.pitch === note.pitch &&
      frames[i + 2]?.pitch === note.pitch &&
      frames[i + 2]?.confident
    ) {
      emit(at);
      onset = at;
      votes.clear();
    }
    const score = (votes.get(note.pitch) ?? 0) + (note.confident ? 2 : 1);
    votes.set(note.pitch, score);
    if (score > (votes.get(pitch) ?? 0)) pitch = note.pitch;
  }
  emit(end);
}

// Keep raw times independent of tempo and the instrument.
export function detect(input: Float32Array, sampleRate: number): Detection[] {
  const stride = Math.max(1, Math.floor(sampleRate / 11025));
  const rate = sampleRate / stride;
  const samples = new Float32Array(Math.floor(input.length / stride));
  for (let i = 0; i < samples.length; i++) {
    let sum = 0;
    for (let j = 0; j < stride; j++) sum += input[i * stride + j];
    samples[i] = sum / stride;
  }
  const hop = Math.round(rate * 0.01);
  const levels: number[] = [],
    brightness: number[] = [];
  for (let i = 0; i < samples.length; i += hop) {
    let energy = 0,
      high = 0;
    const end = Math.min(i + hop, samples.length);
    for (let j = i; j < end; j++) {
      energy += samples[j] ** 2;
      high += (samples[j] - (samples[j - 1] ?? 0)) ** 2;
    }
    levels.push(Math.sqrt(energy / hop));
    brightness.push(Math.sqrt(high / hop));
  }
  // Use the quietest frames to reject steady room noise, but don't gate
  // out softer notes in a phrase with no silent lead-in.
  const sorted = [...levels].sort((a, b) => a - b);
  const peak = sorted.at(-1) ?? 0;
  const floor = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const gate = Math.max(0.0002, peak * 0.04, Math.min(floor * 2, peak * 0.12));
  const notes: Detection[] = [];
  let attack = -1,
    last = 0;
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] < gate) continue;
    if (
      attack < 0 ||
      i - last >= 4 ||
      (i - attack >= 10 && (rises(levels, i) || rises(brightness, i)))
    ) {
      if (attack >= 0) trackPitch(samples, rate, hop, attack, last + 1, notes);
      attack = i;
    }
    last = i;
  }
  if (attack >= 0) trackPitch(samples, rate, hop, attack, last + 1, notes);
  return notes;
}

export function positions(pitch: number, name: Riff["tuning"], capo = 0) {
  return tunings[name]
    .map((open, string) => ({
      string,
      fret: pitch - open - capo,
    }))
    .filter(({ fret }) => fret >= 0 && fret <= 24)
    .sort((a, b) => a.fret - b.fret);
}

export type DraftNote = {
  pitch: number;
  string: number;
  step: number;
  length: number;
  confidence: "Clear" | "Check" | "Edited";
};

export function quantise(
  notes: Detection[],
  bpm: number,
  name: Riff["tuning"],
  capo = 0,
) {
  const draft: DraftNote[] = [];
  const eighth = 30 / bpm;
  for (const note of notes) {
    const step = Math.round(note.onset / eighth);
    const position = positions(note.pitch, name, capo)[0];
    if (!position || step >= 16 || draft.at(-1)?.step === step) continue;
    draft.push({
      pitch: note.pitch,
      string: position.string,
      step,
      length: Math.max(1, Math.round(note.duration / eighth)),
      confidence:
        note.confident && Math.abs(note.onset / eighth - step) < 0.3
          ? "Clear"
          : "Check",
    });
  }
  return draft;
}

export function toRiff(
  draft: DraftNote[],
  name: Riff["tuning"],
  capo = 0,
): Riff {
  const ordered = [...draft].sort((a, b) => a.step - b.step);
  return {
    ...emptyRiff,
    tuning: name,
    notes: ordered.map(({ step, string, pitch, length }, i) => ({
      ...positions(pitch, name, capo).find((p) => p.string === string)!,
      step,
      length: Math.min(
        length,
        8 - (step % 8),
        (ordered[i + 1]?.step ?? 16) - step,
      ),
      accent: false,
      palm: false,
    })),
  };
}
