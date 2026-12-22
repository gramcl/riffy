import type { Schedule } from "./timing";

export const guitars = {
  acoustic: "Steel-string",
  clean: "Clean electric",
  drive: "Overdriven",
};
export type Sound = {
  guitar: keyof typeof guitars;
  tone: number;
  room: number;
  strum: number;
};
export const defaults: Sound = {
  guitar: "acoustic",
  tone: 55,
  room: 24,
  strum: 60,
};
const rate = 24000;
const files = import.meta.glob<string>("./samples/*/*.mp3", {
  eager: true,
  query: "?inline",
  import: "default",
});
const cache = new Map<string, Promise<Float32Array>>();
let decoder: OfflineAudioContext | undefined;

async function decode(url: string) {
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  decoder ??= new OfflineAudioContext(1, 1, rate);
  const buffer = await decoder.decodeAudioData(bytes.buffer);
  const pcm = buffer.getChannelData(0);
  if (buffer.numberOfChannels === 2) {
    const right = buffer.getChannelData(1);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] + right[i]) / 2;
  }
  // Match attack loudness without flattening the natural decay of each note.
  const attack = pcm.subarray(0, rate * 0.4);
  const rms = Math.sqrt(
    attack.reduce((sum, x) => sum + x * x, 0) / attack.length,
  );
  if (!rms) throw Error("Silent sample");
  const gain = 0.072 / rms;
  for (let i = 0; i < pcm.length; i++) pcm[i] *= gain;
  return pcm;
}

async function loadNotes(score: Schedule, guitar: Sound["guitar"]) {
  const pitches = new Set(score.events.map((e) => e.pitch));
  const available = Object.keys(files)
    .filter((path) => path.startsWith(`./samples/${guitar}/`))
    .map((path) => parseInt(path.split("/").at(-1)!));
  const bank = new Map<number, Float32Array>();
  await Promise.all(
    [...pitches].map(async (pitch) => {
      const nearest = available.reduce((a, b) =>
        Math.abs(a - pitch) <= Math.abs(b - pitch) ? a : b,
      );
      const path = `./samples/${guitar}/${nearest}.mp3`;
      if (!cache.has(path))
        cache.set(
          path,
          decode(files[path]).catch((error) => {
            cache.delete(path);
            throw error;
          }),
        );
      const sample = await cache.get(path)!;
      if (pitch === nearest) bank.set(pitch, sample);
      else {
        // Interpolate the nearest recorded voice for frets outside the chord bank.
        const ratio = 2 ** ((pitch - nearest) / 12);
        const shifted = new Float32Array(
          Math.floor((sample.length - 1) / ratio),
        );
        for (let i = 0; i < shifted.length; i++) {
          const at = i * ratio,
            j = Math.floor(at);
          shifted[i] = sample[j] + (sample[j + 1] - sample[j]) * (at - j);
        }
        bank.set(pitch, shifted);
      }
    }),
  );
  return bank;
}

export function guitarOutput(
  sound: Sound,
  fallback: (active: boolean) => void,
) {
  return async (score: Schedule) => {
    const bank = await loadNotes(score, sound.guitar).catch(() => undefined);
    return (ctx: BaseAudioContext) => {
      fallback(!bank);
      return render(ctx, score, sound, bank);
    };
  };
}

function synth(pitch: number, length: number) {
  const step = (2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)) / rate;
  return Float32Array.from({ length }, (_, i) => {
    const t = i / rate,
      x = i * step;
    return (
      0.12 *
      Math.exp(-1.3 * t) *
      (Math.sin(x) +
        Math.exp(-4 * t) *
          (0.46 * Math.sin(2 * x) +
            0.26 * Math.sin(3 * x) +
            0.18 * Math.sin(5 * x)))
    );
  });
}

// Short, damped reflections share the same buffer as the dry signal, so Stop
// also silences the room. A soft knee bounds peaks on dense six-string chords.
function finish(pcm: Float32Array, { tone, room }: Sound, trim: number) {
  const alpha = 1 - Math.exp((-2 * Math.PI * 800 * 12 ** (tone / 100)) / rate);
  let filtered = 0;
  for (let i = 0; i < pcm.length; i++) {
    filtered += alpha * (pcm[i] - filtered);
    pcm[i] = filtered;
  }
  if (room) {
    const dry = pcm.slice();
    for (const delay of [701, 911, 1103, 1277]) {
      const line = new Float32Array(delay);
      for (let i = 0; i < pcm.length; i++) {
        const j = i % delay,
          echo = line[j];
        line[j] = dry[i] + echo * 0.59;
        pcm[i] += echo * room * 0.00165;
      }
    }
  }
  for (let i = 0; i < pcm.length; i++)
    pcm[i] =
      trim *
      0.94 *
      Math.tanh(pcm[i] * 1.35) *
      Math.min(1, i / 24, (pcm.length - 1 - i) / 96);
}

function render(
  ctx: BaseAudioContext,
  score: Schedule,
  sound: Sound,
  bank?: Map<number, Float32Array>,
) {
  const buffer = ctx.createBuffer(1, Math.round(score.duration * rate), rate);
  const pcm = buffer.getChannelData(0);
  for (const { pitch, at, end, release = 0.085, level } of score.events) {
    const start = Math.round(at * rate);
    const length = Math.round(end * rate) - start;
    const sample = bank?.get(pitch) ?? synth(pitch, length);
    const count = Math.min(length, sample.length);
    const fade = count < length ? rate * 0.35 : release * rate;
    for (let i = 0; i < count; i++) {
      const envelope = Math.min(1, i / 36, (count - i) / fade);
      pcm[(start + i) % pcm.length] += level * sample[i] * envelope;
    }
  }
  // Match integrated loudness on Em C G D at 96 BPM. The driven samples
  // sustain much longer even when their initial attacks have equal energy.
  const trim = { acoustic: 1, clean: 0.88, drive: 0.5 };
  finish(pcm, sound, bank ? trim[sound.guitar] : 1);
  return buffer;
}
