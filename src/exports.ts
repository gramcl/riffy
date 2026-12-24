import type { Mix } from "./audio";
import { bandOutput, compileBand } from "./band";
import { guitarOutput, type Sound } from "./guitar";
import { barTicks, type Song, type Project } from "./music";
import { printTab } from "./riff";
import { timeline, placed } from "./song";
import { schedule, ticksPerBeat, type NoteSequence } from "./timing";

export function textSheet(project: Project, part: string) {
  const lines = [
    project.title,
    `${project.bpm} BPM · 4/4 · ${project.capo ? `Capo ${project.capo}, relative frets` : "No capo"}`,
    "Each tab column is an eighth. h hammer-on, p pull-off, / slide, b bend (semitones), ~ vibrato, ~~~ hold, > accent, m mute, s soft, ! hard.",
  ];
  if (part === "Song") {
    for (const { section, first, last } of timeline(project.song!)) {
      lines.push("", `${section.name} · ${section.intensity}`, section.notes);
      const bars = Array.from({ length: last - first + 1 }, () => "Rest");
      for (const { clip, startTick } of placed(section)) {
        const at = startTick / barTicks;
        if (clip.kind === "chords")
          clip.bars.forEach((b, i) => (bars[at + i] = b.symbol));
        else
          for (const i of [0, 1])
            bars[at + i] = `${clip.riff.tuning}\n${printTab(clip.riff, i * 8)}`;
      }
      bars.forEach((b, i) => lines.push(`${first + i}. ${b}`));
    }
  } else if (part === "Chords")
    project.bars.forEach((b, i) => lines.push(`${i + 1}. ${b.symbol}`));
  else
    lines.push(
      project.riff!.tuning,
      printTab(project.riff!, 0),
      "",
      printTab(project.riff!, 8),
    );
  return new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
}

export async function renderMix(
  ctx: BaseAudioContext,
  sequence: NoteSequence,
  sound: Sound,
  mix: Mix,
  song?: Song,
  capo = 0,
): Promise<AudioBuffer> {
  const render = await guitarOutput(sound, () => {})(schedule(sequence));
  const guitar = render(ctx);
  const output = ctx.createBuffer(2, guitar.length, guitar.sampleRate);
  const left = output.getChannelData(0),
    right = output.getChannelData(1);
  if (!song?.band) {
    // Without backing, Transport routes the mono guitar straight to master.
    left.set(guitar.getChannelData(0));
    right.set(left);
    return output;
  }

  const backing = bandOutput(song, song.band, sequence.bpm, capo)(ctx, guitar);
  const solo = Object.values(mix).some((track) => track.solo);
  for (const [id, buffer] of Object.entries({ guitar, ...backing })) {
    const track = mix[id];
    if (track.mute || (solo && !track.solo)) continue;
    // StereoPannerNode uses equal-power panning for mono inputs.
    const angle = ((track.pan + 1) * Math.PI) / 4;
    const l = track.volume * Math.cos(angle),
      r = track.volume * Math.sin(angle);
    const pcm = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) {
      left[i] += pcm[i] * l;
      right[i] += pcm[i] * r;
    }
  }
  return output;
}

export function wav(buffer: AudioBuffer): Blob {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const frameSize = channels.length * 2;
  const size = buffer.length * frameSize;
  const data = new DataView(new ArrayBuffer(44 + size));
  const tag = (offset: number, name: string) => {
    for (let i = 0; i < name.length; i++)
      data.setUint8(offset + i, name.charCodeAt(i));
  };
  tag(0, "RIFF");
  data.setUint32(4, 36 + size, true);
  tag(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); // linear PCM
  data.setUint16(22, channels.length, true);
  data.setUint32(24, buffer.sampleRate, true);
  data.setUint32(28, buffer.sampleRate * frameSize, true);
  data.setUint16(32, frameSize, true);
  data.setUint16(34, 16, true);
  tag(36, "data");
  data.setUint32(40, size, true);
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (const channel of channels) {
      const x = Math.max(-1, Math.min(1, channel[i]));
      data.setInt16(offset, Math.round(x * (x < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return new Blob([data.buffer], { type: "audio/wav" });
}

// Standard MIDI files store delta ticks in big-endian groups of seven bits.
function delta(ticks: number) {
  const bytes = [ticks & 127];
  while ((ticks >>>= 7)) bytes.unshift(128 | (ticks & 127));
  return bytes;
}

export function midi(sequence: NoteSequence, song?: Song, capo = 0): Blob {
  const { bpm, lengthTicks, notes } = sequence;
  const tempo = Math.round(60000000 / bpm);
  const conductor = [0, 0xff, 0x51, 3, tempo >> 16, tempo >> 8, tempo];
  conductor.push(0, 0xff, 0x58, 4, 4, 2, 24, 8); // 4/4
  conductor.push(...delta(lengthTicks), 0xff, 0x2f, 0);
  const tracks = [Uint8Array.from(conductor)];

  function instrument(
    name: string,
    channel: number,
    program: number,
    part: NoteSequence["notes"],
  ) {
    const bytes = [
      0,
      0xff,
      3,
      name.length,
      ...new TextEncoder().encode(name),
      0,
      0xc0 | channel,
      program,
    ];
    const events: { tick: number; pitch: number; velocity: number }[] = [];
    const releases = new Map<number, { start: number; tick: number }>();
    for (const note of [...part].sort((a, b) => a.startTick - b.startTick)) {
      const { pitch, startTick, durationTicks, level } = note;
      const tick = Math.round(startTick);
      if (tick >= lengthTicks) continue;
      const end = Math.min(
        lengthTicks,
        Math.max(tick + 1, Math.round(startTick + durationTicks)),
      );
      // A ringing string's late note-off must not silence its next attack.
      const previous = releases.get(pitch);
      if (previous?.start === tick) {
        // Two strings sounding in unison share one MIDI key.
        previous.tick = Math.max(previous.tick, end);
        continue;
      }
      if (previous && previous.tick > tick) previous.tick = tick;
      const off = { start: tick, tick: end, pitch, velocity: 0 };
      releases.set(pitch, off);
      events.push(
        {
          tick,
          pitch,
          velocity: Math.max(1, Math.min(127, Math.round(level * 90))),
        },
        off,
      );
    }
    let cursor = 0;
    // Stable ordering puts each release before a retrigger on the same tick.
    for (const { tick, pitch, velocity } of events.sort(
      (a, b) => a.tick - b.tick,
    )) {
      bytes.push(
        ...delta(tick - cursor),
        (velocity ? 0x90 : 0x80) | channel,
        pitch,
        velocity,
      );
      cursor = tick;
    }
    bytes.push(...delta(lengthTicks - cursor), 0xff, 0x2f, 0);
    tracks.push(Uint8Array.from(bytes));
  }

  // Channel-wide pitch bends would also detune other ringing strings. Give
  // legato transitions two editable pitches and keep vibrato on its root.
  const guitar = notes.flatMap((note) => {
    const { gesture } = note;
    if (!gesture || gesture.kind === "vibrato") return [note];
    const first =
      Math.min(note.durationTicks, (bpm * ticksPerBeat) / 60) *
      (gesture.kind === "slide" ? 0.5 : 0.45);
    return [
      { ...note, durationTicks: first },
      {
        ...note,
        pitch: note.pitch + gesture.semitones,
        startTick: note.startTick + first,
        durationTicks: note.durationTicks - first,
      },
    ];
  });
  instrument("Guitar", 0, 25, guitar);
  if (song?.band) {
    const { bass, hits } = compileBand(song, song.band, bpm, capo);
    instrument(
      "Bass",
      1,
      33,
      bass.map(({ tick, pitch }, i) => ({
        startTick: tick,
        pitch,
        level: 1,
        durationTicks: Math.min(
          ticksPerBeat * 0.92,
          (bass[i + 1]?.tick ?? Infinity) - tick,
          barTicks - (tick % barTicks),
        ),
      })),
    );
    instrument(
      "Drums",
      9,
      0,
      hits.map(({ tick, lane, velocity }) => ({
        startTick: tick,
        pitch: { kick: 36, snare: 38, hat: 42 }[lane],
        level: velocity,
        durationTicks: ticksPerBeat / 4,
      })),
    );
  }
  const header = [0, 0, 0, 6, 0, 1, 0, tracks.length]; // format 1
  header.push(ticksPerBeat >> 8, ticksPerBeat);
  const file: BlobPart[] = ["MThd", Uint8Array.from(header)];
  for (const track of tracks) {
    const size = track.length;
    file.push(
      "MTrk",
      Uint8Array.of(size >>> 24, size >>> 16, size >>> 8, size),
      track,
    );
  }
  return new Blob(file, { type: "audio/midi" });
}
