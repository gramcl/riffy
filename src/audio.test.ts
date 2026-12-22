// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { Transport } from "./audio";

test("plain notes loop after two bars including silence, and Stop cuts the whole buffer", async () => {
  const source = {
    loop: false,
    start: vi.fn(),
    stop: vi.fn(),
    disconnect: vi.fn(),
    connect: (gain: GainNode) => gain,
  };
  const clock = { currentTime: 12 };
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      get currentTime() {
        return clock.currentTime;
      }
      async resume() {}
      createGain() {
        return { gain: {}, connect: vi.fn() };
      }
      createBufferSource() {
        return source;
      }
      createBuffer(_channels: number, length: number, rate: number) {
        return { duration: length / rate };
      }
    },
  );
  const frame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  const transport = new Transport();
  const position = vi.fn();
  try {
    await transport.play(
      {
        bpm: 96,
        lengthTicks: 3840,
        notes: [
          { pitch: 48, startTick: 0, durationTicks: 480, level: 1 },
          { pitch: 55, startTick: 1920, durationTicks: 240, level: 0.5 },
        ],
      },
      true,
      1,
      position,
      async ({ duration, events }) => {
        expect(
          events.map(({ pitch, at, end, level }) => [
            pitch,
            at,
            end - at,
            level,
          ]),
        ).toEqual([
          [48, 0, 0.625, 1],
          [55, 2.5, 0.3125, 0.5],
        ]);
        expect(duration).toBe(5);
        return (ctx) => ctx.createBuffer(1, duration * 24000, 24000);
      },
    );
    expect(source.start).toHaveBeenCalledWith(12);
    expect(source.loop).toBe(true);
    clock.currentTime = 16.375;
    frame.mock.calls[0][0](0);
    expect(position).toHaveBeenLastCalledWith(3360);
    clock.currentTime = 17;
    frame.mock.calls[1][0](0);
    expect(position).toHaveBeenLastCalledWith(0);
    transport.stop();
    expect(source.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
  } finally {
    frame.mockRestore();
    vi.unstubAllGlobals();
  }
});
