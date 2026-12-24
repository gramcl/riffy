import { z } from "zod";

export const takeSchema = z.object({
  id: z.string(),
  name: z.string(),
  created: z.number(),
  audio: z.instanceof(Blob),
  start: z.number().nonnegative(),
  end: z.number().positive().optional(),
  sectionId: z.string().optional(),
  songStart: z.number().optional(), // Downbeat in the original mic recording, in seconds.
  syncMs: z.number().min(-500).max(500).optional(),
});
export type Backing = (ctx: BaseAudioContext) => Promise<AudioBuffer>;
export type Take = z.infer<typeof takeSchema>;
export type TakeStore = {
  initial: Take[];
  put: (take: Take) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
};

export function downloadTake(take: Take) {
  const link = document.createElement("a");
  const type = take.audio.type.split(";")[0];
  const extension =
    type === "audio/mp4"
      ? "m4a"
      : (/^audio\/(ogg|wav|mp3|aac|flac)$/.exec(type)?.[1] ?? "webm");
  link.download = `${take.name}.${extension}`;
  link.href = URL.createObjectURL(take.audio);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function capture(
  ctx: AudioContext,
  bpm: number,
  meter: (level: number, status: string) => void,
  finish: (audio?: Blob, error?: string, songStart?: number) => void,
  backing?: Backing,
) {
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  let songStart: number | undefined;
  const sources: AudioScheduledSourceNode[] = [];
  let frame = 0,
    timer = 0,
    closed = false,
    downbeat = 0,
    cancelled = false,
    preparing = !!backing,
    interrupted = false;
  const chunks: Blob[] = [];
  function release() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    for (const source of sources.splice(0)) {
      source.onended = null;
      source.stop();
    }
    stream?.getTracks().forEach((track) => track.stop());
  }
  function stop() {
    if (closed) return;
    closed = true;
    cancelled = ctx.currentTime < downbeat;
    if (recorder?.state === "recording") recorder.stop();
    release();
    if (!recorder)
      finish(
        undefined,
        interrupted ? "Microphone disconnected. Try again." : undefined,
      );
  }
  async function begin() {
    try {
      await ctx.resume();
      if (closed) return;
      const song = await backing?.(ctx);
      if (closed) return;
      preparing = false;
      meter(0, "Waiting for microphone…");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (closed) return release();
      stream.getAudioTracks()[0].onended = () => {
        interrupted = true;
        stop();
      };
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const beat = bpm ? 60 / bpm : 0;
      downbeat = ctx.currentTime + 4 * beat + (song ? 0.05 : 0);
      let started = downbeat;
      function update() {
        analyser.getFloatTimeDomainData(samples);
        const peak = samples.reduce((v, x) => Math.max(v, Math.abs(x)), 0);
        const seconds = Math.floor(ctx.currentTime - started);
        meter(
          Math.sqrt(peak),
          !recorder || seconds < 0
            ? `Count-in · ${Math.min(4, Math.max(1, Math.ceil((downbeat - ctx.currentTime) / beat)))}`
            : `Recording · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
        );
        frame = requestAnimationFrame(update);
      }
      if (song) {
        const player = ctx.createBufferSource();
        player.buffer = song;
        player.connect(ctx.destination);
        player.onended = stop;
        player.start(downbeat);
        sources.push(player);
      }
      if (beat) {
        for (let i = 0; i < 4; i++) {
          const click = ctx.createOscillator(),
            gain = ctx.createGain();
          const at = downbeat - (4 - i) * beat;
          click.frequency.value = i ? 1000 : 1500;
          gain.gain.setValueAtTime(0.16, at);
          gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
          click.connect(gain).connect(ctx.destination);
          click.start(at);
          click.stop(at + 0.05);
          sources.push(click);
        }
        update();
        // Warm up the encoder before the downbeat. The timer isn't the clock:
        // measure the actual lead (or delay) against the scheduled song start.
        await new Promise<void>((resolve) => {
          timer = window.setTimeout(
            resolve,
            1000 * (downbeat - ctx.currentTime) - (song ? 150 : 0),
          );
        });
      }
      if (closed) return;
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        interrupted = true;
        stop();
      };
      recorder.onstop = () => {
        release();
        if (cancelled) {
          finish(
            undefined,
            interrupted ? "Microphone disconnected. Try again." : undefined,
          );
          return;
        }
        const audio = chunks.length
          ? new Blob(chunks, { type: chunks[0].type || recorder!.mimeType })
          : undefined;
        finish(
          audio,
          interrupted || !closed
            ? "Recording interrupted. Check the partial take if available."
            : !audio
              ? "No audio captured. Try a longer recording."
              : undefined,
          songStart,
        );
      };
      recorder.start(1000);
      if (song) songStart = downbeat - ctx.currentTime;
      else started = ctx.currentTime;
      if (!beat) update();
    } catch (error) {
      release();
      if (!closed) {
        closed = true;
        finish(
          undefined,
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Microphone access denied. Allow it in your browser’s site settings and try again."
            : preparing
              ? "Could not prepare the song. Try again or record without it."
              : "Could not start recording. Check your microphone and try again.",
        );
      }
    }
  }
  void begin();
  return stop;
}
