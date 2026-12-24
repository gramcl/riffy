import { z } from "zod";

export const takeSchema = z.object({
  id: z.string(),
  name: z.string(),
  created: z.number(),
  audio: z.instanceof(Blob),
  start: z.number().nonnegative(),
  end: z.number().positive().optional(),
  sectionId: z.string().optional(),
});
export type Take = z.infer<typeof takeSchema>;
export type TakeStore = {
  initial: Take[];
  put: (take: Take) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
};

export function downloadTake(take: Take) {
  const link = document.createElement("a");
  const type = take.audio.type.split(";")[0];
  const extension = type === "audio/mp4" ? "m4a" : type.split("/")[1] || "webm";
  link.download = `${take.name}.${extension}`;
  link.href = URL.createObjectURL(take.audio);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function capture(
  ctx: AudioContext,
  bpm: number,
  meter: (level: number, status: string) => void,
  finish: (audio?: Blob, error?: string) => void,
) {
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  let frame = 0,
    timer = 0,
    closed = false,
    interrupted = false;
  const chunks: Blob[] = [];
  function release() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
  }
  function stop() {
    if (closed) return;
    closed = true;
    if (recorder?.state === "recording") recorder.stop();
    else if (!recorder)
      finish(
        undefined,
        interrupted ? "Microphone disconnected. Try again." : undefined,
      );
    release();
  }
  async function begin() {
    try {
      const resumed = ctx.resume();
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
      await resumed;
      if (closed) return;
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const beat = bpm ? 60 / bpm : 0;
      const until = ctx.currentTime + 4 * beat;
      let started = until;
      function update() {
        analyser.getFloatTimeDomainData(samples);
        const peak = samples.reduce((v, x) => Math.max(v, Math.abs(x)), 0);
        const seconds = Math.floor(ctx.currentTime - started);
        meter(
          Math.sqrt(peak),
          !recorder
            ? `Count-in · ${Math.max(1, Math.ceil((until - ctx.currentTime) / beat))}`
            : `Recording · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
        );
        frame = requestAnimationFrame(update);
      }
      if (beat) {
        for (let i = 0; i < 4; i++) {
          const click = ctx.createOscillator(),
            gain = ctx.createGain();
          const at = until - (4 - i) * beat;
          click.frequency.value = i ? 1000 : 1500;
          gain.gain.setValueAtTime(0.16, at);
          gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
          click.connect(gain).connect(ctx.destination);
          click.start(at);
          click.stop(at + 0.05);
        }
        update();
        await new Promise<void>((resolve) => {
          timer = window.setTimeout(resolve, 4000 * beat);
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
        );
      };
      recorder.start(1000);
      started = ctx.currentTime;
      if (!beat) update();
    } catch (error) {
      release();
      if (!closed)
        finish(
          undefined,
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Microphone access denied. Allow it in your browser’s site settings and try again."
            : "Could not start recording. Check your microphone and try again.",
        );
    }
  }
  void begin();
  return stop;
}
