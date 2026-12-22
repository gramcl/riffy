import { expect, test } from "@playwright/test";

test("enter a riff by hand, compare its repeat and restore Drop D without losing chords", async ({
  page,
}) => {
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Try an example");
  await click("Riff tab");
  const cell = (string: number, step: number) =>
    page.locator(`[data-cell="${string}-${step}"]`);
  const input = page.getByLabel("Fret", { exact: true });
  for (const [i, root] of [0, 3, 5, 3].entries()) {
    await cell(0, 2 * i).click();
    for (const [string, fret] of [root, root + 2, root + 2].entries()) {
      if (string) await page.keyboard.press("ArrowUp");
      await page.keyboard.press(String(fret));
      await input.press("Enter");
      await expect(cell(string, i * 2)).toHaveText(String(fret));
    }
  }
  await click("Repeat bar 1");
  function capture() {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const pcm = this.buffer!.getChannelData(0);
      const energy = (a: number, b: number) =>
        pcm.slice(a, b).reduce((sum, v) => sum + v * v, 0);
      document.body.dataset.playback = JSON.stringify([
        this.buffer!.duration,
        this.loop,
        energy(0, 60000),
        energy(111000, 118000),
      ]);
      start.apply(this, args);
    };
  }
  await page.evaluate(capture);
  await page.addInitScript(capture);
  async function hear(name: string) {
    await page.evaluate(() => delete document.body.dataset.playback);
    await click(name);
    await page.waitForSelector("body[data-playback]");
    return JSON.parse(
      (await page.locator("body").getAttribute("data-playback"))!,
    );
  }
  const first = page.locator(".tabBar").first().locator(".attack");
  const original = await first.allTextContents();
  const gap = await hear("Rest last beat");
  expect(gap.slice(0, 2)).toEqual([5, true]);
  await expect(page.locator(".tabGrid [data-changed=true]")).toHaveText([
    "5",
    "5",
    "3",
  ]);
  await expect(first).toHaveText(original);
  const full = await hear("Original");
  expect(full[2]).toBe(gap[2]);
  expect(full[3]).toBeGreaterThan(1);
  expect(gap[3]).toBeLessThan(full[3] * 0.01);
  await click("Discard");
  await expect(cell(0, 14)).toHaveText("3");
  await click("Rest last beat");
  await click("Apply variation");
  await expect(cell(0, 14)).toHaveText("");
  await expect(first).toHaveText(original);
  await click("Undo");
  await expect(cell(0, 14)).toHaveText("3");
  await click("Push last attack");
  await expect(cell(0, 13)).toHaveText("3");
  await click("Discard");
  const tuning = page.getByLabel("Riff tuning");
  page.once("dialog", (d) => d.dismiss());
  await tuning.selectOption("Drop D");
  await expect(tuning).toHaveValue("Standard");
  page.once("dialog", (d) => d.accept());
  await tuning.selectOption("Drop D");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(tuning).toHaveValue("Drop D");
  await expect(first).toHaveText(original);
  for (const voice of ["Steel-string", "Clean electric", "Overdriven"]) {
    await click(voice);
    expect((await hear("Play"))[2]).toBeGreaterThan(1);
    await expect(page.getByText(/samples unavailable/)).toHaveCount(0);
    await click("Stop");
  }
  await click("Chords");
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G"]);
});

test("narrow tab editor checks overlap, articulations, rests and event summary", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Riff tab");
  await page.getByLabel("Fret", { exact: true }).fill("12");
  await click("Set fret");
  await click("Accent");
  await click("Palm mute");
  await page.locator(".riff summary").click();
  await expect(page.locator(".riff details")).toContainText(
    "string 6, fret 12, 2/8, accent, palm mute",
  );
  await click("Bar 1, 1 &, string 6: held");
  await page.getByLabel("Fret", { exact: true }).fill("4");
  await click("Set fret");
  await expect(page.getByRole("alert")).toContainText("overlaps");
  await click("Rest column");
  await expect(page.locator(".riff details")).toContainText(
    "string 6, fret 12, 1/8",
  );
  await click("Bar 2, 3, string 2: empty");
  const editor = page.getByRole("group", {
    name: "Edit bar 2, beat 3, string 2",
  });
  await expect(editor).toBeInViewport({ ratio: 1 });
  await click("Show higher frets");
  await click("Fret 24");
  await expect(page.locator('[data-cell="4-12"]')).toHaveText("24");
  await click("Undo");
  await expect(page.getByLabel("Bar 2, 3, string 2: empty")).toBeVisible();
  await click("Bar 1, 1, string 6: fret 12");
  await expect(editor).toHaveCount(0);
  await click("Fret 0");
  await expect(page.locator(".riff details")).toContainText(
    "string 6, fret 0, 1/8, accent, palm mute",
  );
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});
