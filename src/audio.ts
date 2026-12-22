import {
  schedule,
  ticksPerBeat,
  type NoteSequence,
  type Schedule,
} from "./timing";

export type Practice = { countIn: boolean; metronome: boolean };

// Put the lead-in before the loop region so the audio clock plays it only once.
function practiceBuffer(
  ctx: BaseAudioContext,
  music: AudioBuffer,
  beats: number,
  options: Practice,
) {
  const rate = music.sampleRate;
  const frames = music.length / beats;
  const lead = options.countIn ? Math.round(4 * frames) : 0;
  const buffer = ctx.createBuffer(1, lead + music.length, rate);
  const pcm = buffer.getChannelData(0);
  pcm.set(music.getChannelData(0), lead);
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
  private source?: AudioBufferSourceNode;
  private frame = 0;
  private generation = 0;
  private looping = true;
  stop() {
    this.generation++;
    cancelAnimationFrame(this.frame);
    this.source?.stop();
    this.source?.disconnect();
    this.source = undefined;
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
    if (this.source) this.source.loop = value;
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
    const source = ctx.createBufferSource();
    const music = render(ctx);
    const { buffer, offset } =
      practice?.countIn || practice?.metronome
        ? practiceBuffer(
            ctx,
            music,
            sequence.lengthTicks / ticksPerBeat,
            practice,
          )
        : { buffer: music, offset: 0 };
    source.buffer = buffer;
    source.loopStart = offset;
    source.loop = this.looping;
    source.connect(this.gain).connect(ctx.destination);
    const start = ctx.currentTime;
    const duration = music.duration;
    source.onended = () => {
      if (this.source === source) {
        this.stop();
        position(-1);
      }
    };
    source.start(start);
    this.source = source;
    const show = () => {
      const elapsed = ctx.currentTime - start;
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
