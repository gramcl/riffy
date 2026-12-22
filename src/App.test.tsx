// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { example } from "./music";
afterEach(cleanup);
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
test("selected edits, clear and undo preserve the original order", () => {
  render(
    <App initial={example()} save={vi.fn().mockResolvedValue(undefined)} />,
  );
  click("Duplicate");
  click("Move right");
  click("Replace bar 3");
  click("Fmaj7");
  expect(screen.getByLabelText("Bar 3: Fmaj7")).toBeTruthy();
  click("Remove");
  click("Clear");
  click("Undo");
  expect(
    screen
      .getAllByLabelText(/^Bar \d:/)
      .map((el) => el.getAttribute("aria-label")),
  ).toEqual(["Bar 1: Em", "Bar 2: C", "Bar 3: G"]);
});
test("failed autosave keeps the edit and offers a backup", async () => {
  render(
    <App
      initial={example()}
      save={vi.fn().mockRejectedValue(Error("quota"))}
    />,
  );
  click("D");
  expect(await screen.findByText("Export JSON")).toBeTruthy();
  expect(screen.getByLabelText("Bar 4: D")).toBeTruthy();
});
test("unmount stops playback and a new editor starts idle", async () => {
  const start = vi.fn(),
    stop = vi.fn(),
    close = vi.fn();
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      currentTime = 0;
      close = close;
      resume() {
        return Promise.resolve();
      }
      createBuffer() {
        return {
          duration: 7.5,
          getChannelData: () => new Float32Array(180000),
        };
      }
      createGain() {
        return { gain: {}, connect: vi.fn() };
      }
      createBufferSource() {
        return {
          connect: (gain: GainNode) => gain,
          start,
          stop,
          disconnect: vi.fn(),
        };
      }
    },
  );
  const first = render(<App initial={example()} />);
  click("Play");
  try {
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    first.unmount();
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    render(<App initial={example()} />);
    expect(screen.getByText("Stopped")).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
