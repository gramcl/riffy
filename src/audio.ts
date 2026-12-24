import {
  schedule,
  ticksPerBeat,
  type NoteSequence,
  type Schedule,
} from "./timing";

export type Practice = { countIn: boolean; metronome: boolean };
export type Mix = Record<
  string,
  { mute: boolean; solo: boolean; volume: number; pan: number }
>;
export type Backing = (
  ctx: BaseAudioContext,
  guide: AudioBuffer,
) => Record<string, AudioBuffer>;

// Put the lead-in before the loop region so the audio clock plays it only once.
function practiceBuffer(
  ctx: BaseAudioContext,
  music: AudioBuffer,
  beats: number,
  options: Practice,
  clickOnly: boolean,
) {
  const rate = music.sampleRate;
  const frames = music.length / beats;
  const lead = options.countIn ? Math.round(4 * frames) : 0;
  const buffer = ctx.createBuffer(1, lead + music.length, rate);
  const pcm = buffer.getChannelData(0);
  if (!clickOnly) pcm.set(music.getChannelData(0), lead);
  for (
    let beat = lead ? -4 : 0;
    beat < (options.metronome ? beats : 0);
    beat++
  ) {
    const start = lead + Math.round(beat * frames);
    const hz = beat % 4 === 0 ? 1500 : 1000;
    for (let i = 0; i < rate * 0.04; i++) {
      const t = i / rate;
      pcm[start + i] +=
        0.23 * Math.sin(2 * Math.PI * hz * t) * Math.exp(-135 * t);
    }
  }
  return { buffer, offset: lead / rate };
}

export class Transport {
  private ctx?: AudioContext;
  private gain?: GainNode;
  private sources: AudioBufferSourceNode[] = [];
  private routes = new Map<string, { gain: GainNode; pan: StereoPannerNode }>();
  private mix: Mix = {};
  setMix(mix: Mix) {
    this.mix = mix;
    const solo = Object.values(mix).some((t) => t.solo);
    for (const [id, { gain, pan }] of this.routes) {
      const track = mix[id];
      const level = track.mute || (solo && !track.solo) ? 0 : track.volume;
      gain.gain.setTargetAtTime(level, gain.context.currentTime, 0.005);
      pan.pan.setTargetAtTime(track.pan, pan.context.currentTime, 0.005);
    }
  }
  private frame = 0;
  private generation = 0;
  private looping = true;
  stop() {
    this.generation++;
    cancelAnimationFrame(this.frame);
    for (const source of this.sources) {
      source.stop();
      source.disconnect();
    }
    this.sources = [];
    for (const { gain, pan } of this.routes.values()) {
      gain.disconnect();
      pan.disconnect();
    }
    this.routes.clear();
  }
  close() {
    this.stop();
    void this.ctx?.close();
    this.ctx = undefined;
    this.gain = undefined;
  }
  volume(value: number) {
    if (this.gain) this.gain.gain.value = value;
  }
  loop(value: boolean) {
    this.looping = value;
    for (const source of this.sources) source.loop = value;
  }
  async play(
    sequence: NoteSequence,
    loop: boolean,
    volume: number,
    position: (tick: number, count?: number) => void,
    prepare: (
      score: Schedule,
    ) => Promise<(ctx: BaseAudioContext) => AudioBuffer>,
    practice?: Practice,
    backing?: Backing,
  ) {
    this.stop();
    const generation = this.generation;
    const ctx = (this.ctx ??= new AudioContext());
    this.looping = loop;
    this.gain ??= ctx.createGain();
    this.volume(volume);
    // Browsers may leave resume pending while the user blocks sound.
    let timer: number | undefined;
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<void>((resolve) => {
          timer = window.setTimeout(resolve, 3000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (generation !== this.generation) return;
    if (ctx.state !== "running") throw Error("Audio suspended");
    const render = await prepare(schedule(sequence));
    if (generation !== this.generation) return;
    const music = render(ctx);
    const tracks = backing?.(ctx, music);
    const { buffer, offset } =
      practice?.countIn || practice?.metronome
        ? practiceBuffer(
            ctx,
            music,
            sequence.lengthTicks / ticksPerBeat,
            practice,
            !!tracks,
          )
        : { buffer: music, offset: 0 };
    const master = this.gain;
    master.connect(ctx.destination);
    const add = (data: AudioBuffer, id?: string) => {
      const source = ctx.createBufferSource();
      source.buffer = data;
      source.loop = this.looping;
      if (id) {
        const gain = ctx.createGain(),
          pan = ctx.createStereoPanner();
        gain.gain.value = 0;
        source.connect(gain).connect(pan).connect(master);
        this.routes.set(id, { gain, pan });
      } else {
        source.loopStart = offset;
        source.connect(master);
      }
      this.sources.push(source);
      return source;
    };
    const source = tracks ? add(music, "guitar") : add(buffer);
    if (tracks) {
      for (const [id, data] of Object.entries(tracks)) add(data, id);
      this.setMix(this.mix);
    }
    const click = tracks && buffer !== music ? add(buffer) : undefined;
    const start = ctx.currentTime + (tracks ? 0.02 : 0);
    const duration = music.duration;
    source.onended = () => {
      if (generation === this.generation) {
        this.stop();
        position(-1);
      }
    };
    for (const node of this.sources)
      node.start(start + (tracks && node !== click ? offset : 0));
    const show = () => {
      const elapsed = Math.max(0, ctx.currentTime - start);
      if (elapsed < offset) position(0, 1 + Math.floor((4 * elapsed) / offset));
      else
        position(
          (((elapsed - offset) % duration) / duration) * sequence.lengthTicks,
        );
      this.frame = requestAnimationFrame(show);
    };
    show();
  }
}
