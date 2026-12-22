import { compile, type Project } from "./music";

// Render one cycle. The audio device repeats it even if the tab's timers stall.
export function render(
  ctx: BaseAudioContext,
  score: ReturnType<typeof compile>,
) {
  const rate = 24000;
  const buffer = ctx.createBuffer(1, Math.round(score.duration * rate), rate);
  const samples = buffer.getChannelData(0);
  for (const event of score.events) {
    const start = Math.round(event.at * rate),
      end = Math.round((event.at + event.duration) * rate);
    for (const pitch of event.notes) {
      const step = (2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)) / rate;
      for (let i = start; i < end; i++) {
        const t = (i - start) / rate,
          x = step * (i - start);
        const envelope =
          Math.min(1, t * 300, (end - i) / 600) * Math.exp(-1.3 * t);
        samples[i] +=
          0.11 *
          envelope *
          (Math.sin(x) +
            Math.exp(-4 * t) *
              (0.46 * Math.sin(2 * x) +
                0.26 * Math.sin(3 * x) +
                0.18 * Math.sin(5 * x)));
      }
    }
  }
  return buffer;
}

export class Transport {
  private ctx?: AudioContext;
  private gain?: GainNode;
  private source?: AudioBufferSourceNode;
  private frame = 0;
  private generation = 0;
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
    if (this.source) this.source.loop = value;
  }
  async play(
    p: Project,
    loop: boolean,
    volume: number,
    position: (index: number) => void,
  ) {
    this.stop();
    const generation = this.generation;
    const ctx = (this.ctx ??= new AudioContext());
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
    const score = compile(p);
    const source = ctx.createBufferSource();
    source.buffer = render(ctx, score);
    source.loop = loop;
    this.gain ??= ctx.createGain();
    this.volume(volume);
    source.connect(this.gain).connect(ctx.destination);
    const start = ctx.currentTime;
    const duration = source.buffer.duration;
    source.onended = () => {
      if (this.source === source) {
        this.stop();
        position(-1);
      }
    };
    source.start(start);
    this.source = source;
    const show = () => {
      const fraction = ((ctx.currentTime - start) % duration) / duration;
      position(Math.floor(fraction * score.events.length));
      this.frame = requestAnimationFrame(show);
    };
    show();
  }
}
