import { compile, type Project } from "./music";

import { loadNotes, render, type Sound } from "./guitar";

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
    p: Project,
    loop: boolean,
    volume: number,
    position: (index: number) => void,
    sound: Sound,
    fallback: (active: boolean) => void,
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
    const score = compile(p);
    const bank = await loadNotes(score, sound.guitar).catch(() => undefined);
    if (generation !== this.generation) return;
    fallback(!bank);
    const source = ctx.createBufferSource();
    source.buffer = render(ctx, score, sound, this.looping, bank);
    source.loop = this.looping;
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
