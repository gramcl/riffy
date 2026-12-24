import { expect, test } from "vitest";
import { backbeat, bandOutput } from "./band";
import { midi, renderMix, wav } from "./exports";
import { defaults } from "./guitar";
import { bar } from "./music";
import { occurrence, section } from "./song";

const ctx = {
  createBuffer(numberOfChannels: number, length: number, sampleRate: number) {
    const data = Array.from(
      { length: numberOfChannels },
      () => new Float32Array(length),
    );
    return {
      numberOfChannels,
      length,
      sampleRate,
      getChannelData: (i: number) => data[i],
    };
  },
} as BaseAudioContext;
const verse = section("Verse", { kind: "chords", id: "a", bars: [bar("Em")] });
verse.lengthTicks = 3840;
const song = { sections: [verse], order: [occurrence(verse)], band: backbeat };
const sequence = {
  bpm: 120,
  lengthTicks: 3840,
  notes: [{ pitch: 42, startTick: 0, durationTicks: 480, level: 1 }],
};

test("stereo render preserves rests and applies the mixer only with a band", async () => {
  const track = { mute: false, solo: false, volume: 1, pan: 0 };
  const mix = {
    guitar: track,
    bass: { ...track, solo: true, volume: 0.5, pan: -1 },
    drums: { ...track, solo: true, mute: true },
  };
  const guitar = await renderMix(ctx, sequence, defaults, mix);
  expect(guitar.length).toBe(4 * guitar.sampleRate);
  expect(guitar.getChannelData(0).some(Boolean)).toBe(true);
  expect(
    guitar.getChannelData(0).every((x, i) => x === guitar.getChannelData(1)[i]),
  ).toBe(true);
  const stereo = await renderMix(ctx, sequence, defaults, mix, song, 2);
  const bass = bandOutput(
    song,
    backbeat,
    120,
    2,
  )(ctx, guitar).bass.getChannelData(0);
  expect(stereo.getChannelData(0).every((x, i) => x === bass[i] / 2)).toBe(
    true,
  );
  expect(stereo.getChannelData(1).some(Boolean)).toBe(false);
  expect(stereo.getChannelData(0).subarray(48000).some(Boolean)).toBe(false);
});

test("WAV encodes interleaved stereo PCM16 with saturated peaks and correct RIFF lengths", async () => {
  const buffer = ctx.createBuffer(2, 3, 24000);
  buffer.getChannelData(0).set([-2, 0.5, 0]);
  buffer.getChannelData(1).set([2, -0.5, 0]);
  const file = wav(buffer);
  expect(file.type).toBe("audio/wav");
  const bytes = Buffer.from(await file.arrayBuffer());
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8);
  expect(bytes.toString("ascii", 8, 16)).toBe("WAVEfmt ");
  expect(bytes.readUInt16LE(22)).toBe(2);
  expect(bytes.readUInt32LE(24)).toBe(24000);
  expect(bytes.readUInt32LE(28)).toBe(96000);
  expect(bytes.readUInt16LE(34)).toBe(16);
  expect(bytes.toString("ascii", 36, 40)).toBe("data");
  expect(bytes.readUInt32LE(40)).toBe(12);
  expect(
    Array.from({ length: 6 }, (_, i) => bytes.readInt16LE(44 + 2 * i)),
  ).toEqual([-32768, 32767, 16384, -16384, 0, 0]);
});

async function tracks(file: Blob) {
  expect(file.type).toBe("audio/midi");
  const bytes = Buffer.from(await file.arrayBuffer());
  expect(bytes.toString("ascii", 0, 4)).toBe("MThd");
  expect(bytes.readUInt32BE(4)).toBe(6);
  expect(bytes.readUInt16BE(8)).toBe(1);
  expect(bytes.readUInt16BE(12)).toBe(480);
  const parts = [];
  for (let i = 14; i < bytes.length;) {
    expect(bytes.toString("ascii", i, i + 4)).toBe("MTrk");
    const size = bytes.readUInt32BE(i + 4);
    const part = bytes.subarray(i + 8, i + 8 + size);
    expect(part.length).toBe(size);
    parts.push(part);
    i += 8 + size;
  }
  expect(parts.length).toBe(bytes.readUInt16BE(10));
  return parts;
}

test("MIDI keeps the guitar pitch, 120 BPM, one beat of sound and seven beats of rest", async () => {
  const parts = await tracks(midi(sequence));
  expect(parts).toHaveLength(2);
  expect(parts[0].subarray(0, 7)).toEqual(
    Buffer.from([0, 0xff, 0x51, 3, 7, 0xa1, 0x20]),
  );
  expect(parts[0].subarray(-5)).toEqual(Buffer.from([0x9e, 0, 0xff, 0x2f, 0]));
  expect(parts[1].subarray(-14)).toEqual(
    Buffer.from([
      0, 0x90, 42, 90, 0x83, 0x60, 0x80, 42, 0, 0x9a, 0x20, 0xff, 0x2f, 0,
    ]),
  );
});

test("MIDI merges unisons and releases ringing notes before a retrigger", async () => {
  const note = sequence.notes[0];
  const repeat = { ...note, startTick: 480 };
  const ringing = { ...note, durationTicks: 600 };
  const short = { ...note, durationTicks: 120 };
  const actual = midi({ ...sequence, notes: [short, ringing, repeat] });
  const expected = midi({ ...sequence, notes: [note, repeat] });
  expect((await tracks(actual))[1]).toEqual((await tracks(expected))[1]);
});

test("MIDI applies capo only to the backing and maps the kit to General MIDI channel 10", async () => {
  const parts = await tracks(midi(sequence, song, 2));
  expect(parts).toHaveLength(4);
  expect(parts[1]).toEqual((await tracks(midi(sequence)))[1]);
  expect(parts[2].includes(Buffer.from([0xc1, 33, 0, 0x91, 30]))).toBe(true);
  for (const key of [36, 38, 42])
    expect(parts[3].includes(Buffer.from([0x99, key]))).toBe(true);
});
