import { barTicks, chordParts, type Band, type Song } from "./music";
import { placed, timeline } from "./song";
import { compileRiff } from "./riff";
import { secondsPerTick, ticksPerBeat } from "./timing";

const steps = (...hits: number[]) =>
  Array.from({ length: 8 }, (_, i) => hits.includes(i));
const quarters = steps(0, 2, 4, 6);
const eighths = steps(0, 1, 2, 3, 4, 5, 6, 7);
const backbeats = steps(2, 6);
export const drumStyles: Record<
  string,
  Pick<Band, "kick" | "snare" | "hat" | "shuffleDrums">
> = {
  Backbeat: { kick: steps(0, 4), snare: backbeats, hat: eighths },
  Acoustic: { kick: steps(0), snare: backbeats, hat: quarters },
  "Country train": {
    kick: steps(0, 4),
    snare: steps(1, 2, 3, 5, 6, 7),
    hat: quarters,
  },
  "Indie rock": { kick: steps(0, 3, 4, 7), snare: backbeats, hat: eighths },
  "Half-time": { kick: steps(0, 3, 6), snare: steps(4), hat: eighths },
  Funk: { kick: steps(0, 3, 5), snare: backbeats, hat: steps(1, 3, 5, 7) },
  Grunge: { kick: steps(0, 3, 5), snare: steps(4), hat: quarters },
  "Heavy rock": {
    kick: steps(0, 1, 3, 4, 5, 7),
    snare: backbeats,
    hat: eighths,
  },
  Blues: {
    kick: steps(0, 4),
    snare: backbeats,
    hat: eighths,
    shuffleDrums: true,
  },
};
export const bassStyles: Record<string, Pick<Band, "bass" | "movement">> = {
  "Two roots": { bass: steps(0, 4) },
  Downbeat: { bass: steps(0) },
  "Root & fifth": { bass: steps(0, 4), movement: "fifth" },
  "Steady quarters": { bass: quarters },
  "Driving eighths": { bass: eighths },
  Syncopated: { bass: steps(0, 3, 5, 7) },
  "Octave bounce": { bass: steps(0, 1, 3, 4, 5, 7), movement: "octave" },
  Grunge: { bass: steps(0, 3, 5) },
  "Heavy rock": { bass: steps(0, 1, 3, 4, 5, 7) },
  Blues: { bass: eighths, movement: "boogie" },
};
export const backbeat: Band = {
  ...bassStyles["Two roots"],
  ...drumStyles.Backbeat,
};
const eighth = ticksPerBeat / 2;
const drums = ["kick", "snare", "hat"] as const;
type Hit = { lane: (typeof drums)[number]; tick: number; velocity: number };

export function compileBand(song: Song, pattern: Band, bpm: number, capo = 0) {
  const bass: { tick: number; pitch: number }[] = [],
    hits: Hit[] = [];
  for (const { section, first } of timeline(song)) {
    for (const { clip, startTick } of placed(section)) {
      const start = (first - 1) * barTicks + startTick;
      const notes =
        clip.kind === "riff" ? compileRiff(clip.riff, bpm).notes : [];
      const bars =
        clip.kind === "chords"
          ? clip.bars.length
          : clip.riff.lengthTicks / barTicks;
      for (let i = 0; i < bars; i++) {
        const low = notes.find((n) => Math.floor(n.startTick / barTicks) === i);
        if (clip.kind === "riff" && !low) continue;
        const chord =
          clip.kind === "chords" ? chordParts(clip.bars[i].symbol) : undefined;
        const root = chord?.root ?? low!.pitch % 12;
        // Keep the root in the octave starting on the bass's low E.
        const pitch = 28 + ((root + capo + 8) % 12);
        for (let step = 0; step < 8; step++) {
          const tick = start + i * barTicks + step * eighth;
          // In a shuffle the offbeat lands on the last eighth-note triplet.
          const shuffled = tick + (step % 2 ? ticksPerBeat / 6 : 0);
          if (pattern.bass[step]) {
            let note = pitch;
            const fifth = chord?.quality === "dim" ? 6 : 7;
            if (pattern.movement === "fifth" && step >= 4) note += fifth;
            if (pattern.movement === "octave" && step % 2) note += 12;
            const boogie = pattern.movement === "boogie";
            if (boogie) note += [0, fifth, 9, fifth][Math.floor(step / 2)];
            bass.push({ tick: boogie ? shuffled : tick, pitch: note });
          }
          for (const lane of drums)
            if (pattern[lane][step])
              hits.push({
                tick: pattern.shuffleDrums ? shuffled : tick,
                lane,
                velocity: step % 2 ? 0.65 : 1,
              });
        }
      }
    }
  }
  return { bass, hits };
}

// Render into the guide's exact frame count, including trailing rests.
export function bandOutput(song: Song, pattern: Band, bpm: number, capo = 0) {
  const { bass, hits } = compileBand(song, pattern, bpm, capo);
  return (ctx: BaseAudioContext, guide: AudioBuffer) => {
    const rate = guide.sampleRate;
    const frame = (tick: number) =>
      Math.round(tick * secondsPerTick(bpm) * rate);
    const make = () => ctx.createBuffer(1, guide.length, rate);
    const low = make(),
      kit = make(),
      strings = low.getChannelData(0),
      skins = kit.getChannelData(0);
    bass.forEach(({ tick, pitch }, i) => {
      const start = frame(tick),
        phase = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12);
      const length = Math.min(
        frame(ticksPerBeat * 0.92),
        frame(bass[i + 1]?.tick ?? Infinity) - start,
        guide.length - start,
        frame(barTicks - (tick % barTicks)),
      );
      for (let j = 0; j < length; j++) {
        const t = j / rate,
          x = t * phase;
        strings[start + j] =
          0.24 *
          Math.min(1, t * 250, (length - j) / (rate * 0.035)) *
          Math.exp(-2.7 * t) *
          (Math.sin(x) + 0.47 * Math.sin(2 * x) + 0.22 * Math.sin(3 * x));
      }
    });
    let seed = 17;
    for (const { tick, lane, velocity } of hits) {
      const start = frame(tick),
        length = Math.min(
          guide.length - start,
          Math.round(rate * { kick: 0.3, snare: 0.22, hat: 0.08 }[lane]),
        );
      let previous = 0;
      for (let j = 0; j < length; j++) {
        const t = j / rate;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        const sample =
          lane === "kick"
            ? 0.45 *
              Math.sin(2 * Math.PI * (51 * t + 2 * (1 - Math.exp(-48 * t)))) *
              Math.exp(-19 * t)
            : lane === "snare"
              ? 0.23 *
                (noise + 0.55 * Math.sin(2 * Math.PI * 185 * t)) *
                Math.exp(-24 * t)
              : 0.085 * (noise - previous) * Math.exp(-70 * t);
        skins[start + j] += sample * velocity;
        previous = noise;
      }
    }
    return { bass: low, drums: kit };
  };
}
