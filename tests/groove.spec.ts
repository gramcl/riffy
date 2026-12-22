import { expect, test } from "@playwright/test";

test("compare without overwriting, copy, undo, reload and practice with a one-time count-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Try an example");
  await click("Four downs");
  await click("Apply groove");
  await click("Push beat 3");
  const changed = page.locator(".steps [data-changed=true]");
  await expect(changed).toHaveCount(2);
  await expect(changed.first()).toHaveAccessibleName("& of 2: Down, changed");
  await expect(changed.last()).toHaveAccessibleName("Beat 3: Sustain, changed");
  await click("Original");
  await expect(changed.first()).toHaveAccessibleName(
    "& of 2: Sustain, changed",
  );
  await click("Discard");
  await expect(page.getByLabel("Beat 3: Down")).toBeVisible();
  await click("Push beat 3");
  await click("Apply groove");
  await click("Copy to all bars");
  await click("Undo");
  await click("Bar 2: C");
  await expect(page.getByLabel("& of 2: Sustain")).toBeVisible();
  await click("Redo");
  await click("Bar 2: C");
  await click("Up");
  await click("& of 2: Down");
  await click("Accent");
  await click("& of 2: Up");
  await click("Slower");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByLabel("Tempo")).toHaveValue("95");
  await expect(page.getByLabel("& of 2: Down")).toBeVisible();
  await click("Bar 2: C");
  await expect(page.getByLabel("& of 2: accented Up")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await click("Rest");
  await click("Beat 1: Down");
  await click("Beat 2: Down");
  await click("& of 2: accented Up");
  await click("Beat 4: Down");
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const buffer = this.buffer!;
      const samples = buffer.getChannelData(0);
      const pulses = Array.from({ length: 8 }, (_, i) => {
        const at = Math.round((i * buffer.length) / 8);
        return samples.slice(at, at + 400).some((x) => Math.abs(x) > 0.1);
      });
      document.body.dataset.pulses = JSON.stringify(pulses);
      document.body.dataset.offset = String(this.loopStart);
      start.apply(this, args);
    };
  });
  await click("Count-in");
  await click("Loop bar");
  await expect(page.locator(".now")).toContainText("Count-in");
  await expect(page.locator("body")).toHaveAttribute(
    "data-pulses",
    "[true,true,true,true,false,false,false,false]",
  );
  expect(
    Number(await page.locator("body").getAttribute("data-offset")),
  ).toBeCloseTo(240 / 95, 4);
  await click("Metronome");
  await click("Loop bar");
  await expect(page.locator("body")).toHaveAttribute(
    "data-pulses",
    "[true,true,true,true,true,true,true,true]",
  );
  await expect(page.locator(".now")).toHaveText("Bar 2");
  await expect(page.locator(".steps [aria-current=true]")).toHaveCount(1);
  await click("Stop");
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G"]);
});
