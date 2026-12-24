// Run with node tests/transcription.bench.ts. Requires ffmpeg with libopus.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { detect } from "../src/transcription.ts";

// GuitarSet v1.1, Xi et al. (CC BY 4.0), https://doi.org/10.5281/zenodo.3371780
// First eligible eight-note passages from unseen players 03–05, in archive order.
const passages: [string, number, number][] = [
  ["05_BN3-119-G_solo", 6.79498, 10.56393],
  ["05_Jazz2-187-F#_solo", 14.08128, 16.62809],
  ["04_Rock2-142-D_solo", 15.87645, 18.56789],
  ["03_SS2-88-F_solo", 18.76186, 21.19207],
  ["04_Rock2-85-F_solo", 0.99674, 4.1419],
  ["05_BN3-154-E_solo", 6.72947, 9.5151],
  ["03_Rock1-130-A_solo", 4.82102, 7.81208],
  ["03_Rock3-148-C_solo", 0.59305, 3.82905],
  ["04_SS1-68-E_solo", 30.69224, 33.28284],
  ["03_Jazz3-137-Eb_solo", 15.09686, 18.48664],
];

// Held-out arrangements of the bundled FluidR3 samples, not live performances.
const riffs = [
  [40, 43, 47, 52, 50, 47, 43, 40],
  [45, 48, 52, 55, 57, 55, 52, 50],
  [50, 53, 57, 60, 59, 57, 53, 52],
  [55, 59, 62, 67, 66, 62, 59, 55],
  [52, 52, 55, 56, 57, 52, 47, 40],
  [64, 62, 61, 59, 57, 56, 52, 57],
  [43, 50, 47, 55, 53, 50, 48, 47],
  [60, 64, 67, 65, 64, 60, 55, 52],
  [40, 47, 51, 52, 59, 56, 51, 47],
  [45, 52, 57, 60, 62, 61, 57, 45],
];
const rate = 48000;
const pcm = ["-ar", String(rate), "-ac", "1", "-f", "f32le"];
const bank = new Map<string, Float32Array>();
const errors: number[] = [];
let predictions = 0;
function render(i: number, pitches: number[]) {
  const guitar = i % 2 ? "clean" : "acoustic";
  const beat = 60 / [96, 115, 80, 130, 105][i % 5];
  const audio = new Float32Array(Math.ceil(8 * beat * rate));
  const labels = pitches.map((pitch, j) => {
    const file = `src/samples/${guitar}/${pitch}.mp3`;
    if (!bank.has(file)) {
      const data = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        file,
        ...pcm,
        "-",
      ]);
      bank.set(
        file,
        new Float32Array(data.buffer, data.byteOffset, data.length / 4),
      );
    }
    const wave = bank.get(file)!;
    const onset = j * beat + 0.04 + 0.022 * Math.sin(i + j * 7);
    const length = Math.floor(beat * rate * (0.55 + 0.09 * (j % 4)));
    for (let k = 0; k < length; k++)
      audio[Math.round(onset * rate) + k] =
        wave[k] * Math.min(1, (length - k) / 960);
    return { pitch, onset };
  });
  const opus = execFileSync(
    "ffmpeg",
    ["-v", "error", ...pcm, "-i", "-", "-c:a", "libopus", "-f", "ogg", "-"],
    { input: audio },
  );
  const data = execFileSync("ffmpeg", ["-v", "error", "-i", "-", ...pcm, "-"], {
    input: opus,
    maxBuffer: 2 ** 22,
  });
  return {
    labels,
    notes: detect(
      new Float32Array(data.buffer, data.byteOffset, data.length / 4),
      rate,
    ),
  };
}

function microphone(dir: string, [id, start, end]: (typeof passages)[number]) {
  const {
    annotations,
  }: {
    annotations: {
      namespace: string;
      data: { time: number; value: number }[];
    }[];
  } = JSON.parse(readFileSync(join(dir, id + ".jams"), "utf8"));
  const labels = annotations
    .filter((a) => a.namespace === "note_midi")
    .flatMap((a) => a.data)
    .filter((n) => n.time >= start && n.time < end)
    .sort((a, b) => a.time - b.time)
    .map((n) => ({ pitch: Math.round(n.value), onset: n.time - start }));
  if (labels.length !== 8) throw Error(`Expected eight notes in ${id}`);
  const data = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-ss",
    String(start),
    "-i",
    join(dir, id + "_mic.wav"),
    "-t",
    String(end - start),
    "-ar",
    "44100",
    "-ac",
    "1",
    "-f",
    "f32le",
    "-",
  ]);
  return {
    labels,
    notes: detect(
      new Float32Array(data.buffer, data.byteOffset, data.length / 4),
      44100,
    ),
  };
}

const dir = process.argv[2];
const cases = dir
  ? passages.map((p) => microphone(dir, p))
  : riffs.map((p, i) => render(i, p));
for (const [i, { notes, labels }] of cases.entries()) {
  predictions += notes.length;
  // Match in time order and consume each prediction at most once.
  for (const { pitch, onset } of labels) {
    const index = notes.findIndex(
      (n) => n.pitch === pitch && Math.abs(n.onset - onset) <= 0.1,
    );
    if (index < 0) console.log("Miss", i + 1, pitch, onset);
    else errors.push(Math.abs(notes.splice(index, 1)[0].onset - onset) * 1000);
  }
  if (notes.length) console.log("Extra", i + 1, notes);
}
errors.sort((a, b) => a - b);
const n = errors.length;
console.log({
  matches: n,
  predictions,
  precision: n / predictions,
  recall: n / 80,
  medianMs: (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2,
});
