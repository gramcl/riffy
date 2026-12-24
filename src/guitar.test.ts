import { expect, test } from "vitest";
import { backup, compile, example, bar, restore } from "./music";
import { schedule, type Schedule } from "./timing";
import { defaults, guitarOutput, type Sound } from "./guitar";

// Node has no sample decoder, so this exercises the fallback through the same
// pitch cursor, envelope and effect chain used for recorded samples.
async function waveform(
  gesture?: Schedule["events"][number]["gesture"],
  effects: Partial<Sound> = {},
) {
  const render = await guitarOutput(
    { ...defaults, room: 0, ...effects },
    () => {},
  )({
    duration: 1,
    events: [{ pitch: 69, at: 0, end: gesture ? 1 : 0.1, level: 1, gesture }],
  });
  const pcm = new Float32Array(24000);
  render({
    createBuffer: () => ({ getChannelData: () => pcm }),
  } as unknown as BaseAudioContext);
  return pcm;
}

function hz(pcm: Float32Array, time: number) {
  const start = Math.round(time * 24000);
  const crossings = [];
  for (let i = start; i < start + 960; i++)
    if (pcm[i] < 0 && pcm[i + 1] >= 0) crossings.push(i);
  return (24000 * (crossings.length - 1)) / (crossings.at(-1)! - crossings[0]);
}

test("audible legato jumps, slide, bend and vibrato follow their pitch curves", async () => {
  const hammer = await waveform({ kind: "hammer-on", semitones: 4 });
  const pull = await waveform({ kind: "pull-off", semitones: -4 });
  const slide = await waveform({ kind: "slide", semitones: 4 });
  const bend = await waveform({ kind: "bend", semitones: 2 });
  const vibrato = await waveform({ kind: "vibrato", semitones: 0.32 });
  expect(hz(hammer, 0.38)).toBeCloseTo(440, -1);
  expect(hz(hammer, 0.48)).toBeCloseTo(554, -1);
  expect(hz(pull, 0.48)).toBeCloseTo(349, -1);
  expect(hz(slide, 0.48)).toBeCloseTo(494, -1);
  expect(hz(slide, 0.8)).toBeCloseTo(554, -1);
  expect(hz(bend, 0.8)).toBeCloseTo(494, -1);
  expect(hz(vibrato, 0.21)).toBeGreaterThan(444);
  expect(hz(vibrato, 0.3)).toBeLessThan(436);
});

test("effects bypass at zero, saturate peaks and echo within the original buffer", async () => {
  const dry = await waveform();
  const bypass = await waveform(undefined, { drive: 0, delay: 0 });
  const wet = await waveform(undefined, { drive: 100, delay: 100 });
  expect(dry.every((x, i) => x === bypass[i])).toBe(true);
  expect(wet.length).toBe(dry.length);
  expect(wet.every((x) => Math.abs(x) < 1)).toBe(true);
  expect(wet.slice(0, 2400).some((x, i) => Math.abs(x - dry[i]) > 0.05)).toBe(
    true,
  );
  expect(wet.slice(4800, 6720).every((x) => x === 0)).toBe(true);
  expect(wet.slice(6720, 9120).some((x) => Math.abs(x) > 0.05)).toBe(true);
});

test("v1 backup preserves the complete strummed loop and original shapes", () => {
  const file = {
    schemaVersion: 1,
    id: "demo",
    title: "Find an ending",
    revision: 1,
    bpm: 96,
    meter: [4, 4],
    tuning: [40, 45, 50, 55, 59, 64],
    bars: [
      { id: "a", symbol: "Em", shapeId: "em-open" },
      { id: "b", symbol: "C", shapeId: "c-open" },
      { id: "c", symbol: "G", shapeId: "g-open" },
    ],
    catalogueVersion: 1,
    shapes: {
      "em-open": [0, 2, 2, 0, 0, 0],
      "c-open": [null, 3, 2, 0, 1, 0],
      "g-open": [3, 2, 0, 0, 0, 3],
    },
  };
  const project = restore(structuredClone(file));
  expect(backup(project)).toEqual(file);
  const score = schedule(compile(project, 60, true));
  expect(score.duration).toBe(7.5);
  const ms = (seconds: number) => Math.round(seconds * 1000);
  expect(
    score.events.map(({ pitch, at, end }) => [pitch, ms(at), ms(end - at)]),
  ).toEqual([
    [40, 0, 2500],
    [47, 12, 2488],
    [52, 24, 2476],
    [55, 36, 2684],
    [59, 48, 2452],
    [64, 60, 2660],
    [48, 2500, 2500],
    [52, 2512, 2488],
    [55, 2524, 2696],
    [60, 2536, 2464],
    [64, 2548, 2452],
    [43, 5000, 2500],
    [47, 5012, 2488],
    [50, 5024, 2476],
    [55, 5036, 2684],
    [59, 5048, 2672],
    [67, 5060, 2440],
  ]);
});

test("strum starts on the beat, skips muted strings and never stretches the bar", () => {
  const project = { ...example(), bars: [bar("Em"), bar("D")] };
  const hits = schedule(compile(project, 60)).events;
  expect(hits.map((h) => Math.round(h.at * 1000))).toEqual([
    0, 12, 24, 36, 48, 60, 2500, 2512, 2524, 2536,
  ]);
  expect(hits.slice(6).map((h) => h.pitch)).toEqual([50, 57, 62, 66]);
  expect(schedule(compile(project, 0)).events.map((h) => h.at)).toEqual([
    0, 0, 0, 0, 0, 0, 2.5, 2.5, 2.5, 2.5,
  ]);
});
test("open G and high E ring through Em to C, low E damps and fretted notes release", () => {
  const hits = schedule(compile(example(), 60)).events;
  expect(hits.slice(0, 6).map((h) => h.end)).toEqual([
    2.5,
    2.5,
    2.5,
    expect.closeTo(2.72, 12),
    2.5,
    expect.closeTo(2.72, 12),
  ]);
  expect([hits[0].release, hits[1].release]).toEqual([0.035, 0.085]);
  expect(Math.max(...hits.map((h) => h.end))).toBe(7.5);
  expect(
    schedule(compile(example(), 60, true)).events.find(
      (h) => h.pitch === 55 && h.at >= 5,
    )?.end,
  ).toBeCloseTo(7.72);
});
