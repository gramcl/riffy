import { expect, test } from "vitest";
import { compileRiff } from "./riff";
import { detect, positions, quantise, toRiff } from "./transcription";

test("Drop C's open sixth string is below the old pitch floor", () => {
  const samples = Float32Array.from({ length: 24000 }, (_, i) =>
    Math.sin((2 * Math.PI * 65.406 * i) / 48000),
  );
  const draft = quantise(detect(samples, 48000), 120, "Drop C");
  expect(toRiff(draft, "Drop C").notes).toMatchObject([{ string: 0, fret: 0 }]);
});

test("capo fingering uses the sounding pitch but writes relative frets", () => {
  expect(positions(39, "DADGAD", 2)).toEqual([]);
  const draft = quantise(
    [{ pitch: 59, onset: 0, duration: 0.5, confident: true }],
    120,
    "DADGAD",
    2,
  );
  expect(draft[0]).toMatchObject({ string: 4, pitch: 59 });
  draft[0].string = 3;
  const riff = toRiff(draft, "DADGAD", 2);
  expect(riff.notes[0].fret).toBe(2);
  expect(compileRiff(riff, 120).notes[0].pitch + 2).toBe(59);
});

test.each([44100, 48000])(
  "isolated notes, gaps and repeated pitches at %i Hz",
  (rate) => {
    const audio = new Float32Array(rate * 2);
    expect(detect(audio, rate)).toEqual([]);
    const tones = [73.416, 220, 220, 659.255];
    tones.forEach((hz, i) => {
      const first = Math.round((i * 0.5 + 0.065) * rate);
      for (let j = 0; j < rate * 0.28; j++) {
        const phase = (2 * Math.PI * hz * j) / rate;
        audio[first + j] = 0.2 * (Math.sin(phase) + 0.4 * Math.sin(2 * phase));
      }
    });
    const notes = detect(audio, rate);
    expect(notes.map((n) => n.pitch)).toEqual([38, 57, 57, 76]);
    notes.forEach((n, i) =>
      expect(Math.abs(n.onset - i * 0.5 - 0.065)).toBeLessThan(0.015),
    );
  },
);

test("picks on a ringing string and a soft pitch change stay separate in room noise", () => {
  const rate = 48000;
  const input = new Float32Array(rate);
  for (let i = 0; i < input.length; i++) {
    const time = i / rate;
    const hum = 0.003 * Math.sin(2 * Math.PI * 60 * time);
    const pitch = time < 0.6 ? 220 : 246.942;
    const phase = 2 * Math.PI * pitch * time;
    // A fresh pick adds upper partials without doubling the overall volume.
    const pick = time >= 0.35 && time < 0.39 ? 0.04 * Math.sin(7 * phase) : 0;
    input[i] =
      hum + (time >= 0.1 && time < 0.9 ? 0.08 * Math.sin(phase) + pick : 0);
  }
  const notes = detect(input, rate);
  expect(notes.map((n) => n.pitch)).toEqual([57, 57, 59]);
  for (const [i, onset] of [0.1, 0.35, 0.6].entries())
    expect(Math.abs(notes[i].onset - onset)).toBeLessThan(0.04);
});

test("a quiet fundamental wins over a brief octave at the attack", () => {
  const rate = 44100;
  const input = Float32Array.from({ length: rate / 2 }, (_, i) => {
    const hz = i < rate * 0.09 ? 440 : 220;
    return 0.001 * Math.sin((2 * Math.PI * hz * i) / rate);
  });
  expect(detect(input, rate).map((n) => n.pitch)).toEqual([57]);
});

test("alternate positions keep pitch and quantisation respects rests, collisions and bar lines", () => {
  expect(positions(38, "Standard")).toEqual([]);
  expect(positions(38, "Drop D")).toEqual([{ string: 0, fret: 0 }]);
  expect(positions(50, "Standard")).toEqual([
    { string: 2, fret: 0 },
    { string: 1, fret: 5 },
    { string: 0, fret: 10 },
  ]);
  const draft = quantise(
    [0, 0.08, 0.34, 1.75, 2.5, 3.94].map((onset) => ({
      onset,
      pitch: 50,
      duration: 1,
      confident: true,
    })),
    120,
    "Standard",
  );
  expect(draft.map((n) => n.step)).toEqual([0, 1, 7, 10]);
  expect(draft[1].confidence).toBe("Check");
  draft[0].string = 1;
  const riff = toRiff(draft, "Standard");
  expect(riff.notes.map((n) => n.length)).toEqual([1, 4, 1, 4]);
  expect(compileRiff(riff, 120).notes.map((n) => n.pitch)).toEqual([
    50, 50, 50, 50,
  ]);
});
