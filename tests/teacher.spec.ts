import { expect, test, type Page } from "@playwright/test";
import { example } from "../src/music";
import { lesson, turn, type Turn } from "../src/teacher";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const ask = "Where could this go?";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await button(page, "Try an example").click();
});

test("teacher previews match manual audio, Why retains the choice, edits never call the provider", async ({
  page,
}) => {
  const requests: Turn[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/api/teacher")) requests.push(req.postDataJSON());
  });
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const data = this.buffer!.getChannelData(0);
      document.body.dataset.audio = String(
        data.slice(-50000).reduce((sum, v) => sum + v * v, 0),
      );
      start.apply(this, args);
    };
  });
  const hear = async (name: string) => {
    await page.evaluate(() => delete document.body.dataset.audio);
    await button(page, name).click();
    await page.waitForSelector("body[data-audio]");
    return page.locator("body").getAttribute("data-audio");
  };
  await button(page, ask).click();
  await expect(page.getByText("Mock suggestions")).toBeVisible();
  expect(requests[0]).not.toHaveProperty("title");
  await expect(page.locator(".listen b")).toHaveText(["D", "Am", "B7"]);
  await expect(page.getByText(/D♯/)).toHaveCount(0);
  const clips = new Set();
  for (const c of ["D", "Am", "B7"]) {
    const manual = await hear("Preview " + c);
    clips.add(manual);
    expect(await hear("Listen to " + c)).toBe(manual);
    await expect(page.locator(".more b")).toHaveText(c);
  }
  expect(clips.size).toBe(3);
  await button(page, "Reveal theory").click();
  await expect(page.getByText(/D♯.*to E/)).toBeVisible();
  expect(requests).toHaveLength(1);
  await button(page, "Why B7?").click();
  await expect(page.locator(".listen b").first()).toHaveText("B7");
  expect(requests[1].chosen).toBe("b7-open");
  await button(page, "Apply B7").evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G", "B7"]);
  await button(page, "Undo").click();
  await expect(page.locator(".bar")).toHaveCount(3);
  await button(page, "Faster").click();
  expect(requests).toHaveLength(2);
});

test("hint withholds endings, limits can be relaxed, offline audition works at 390px", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Ask the teacher").fill("Just a hint please");
  await button(page, "Ask").click();
  await expect(page.locator(".hint")).toBeVisible();
  await expect(page.locator(".listen")).toHaveCount(0);
  await button(page, "Show me endings").click();
  await expect(page.locator(".lessons strong")).toHaveCount(3);
  await page.getByLabel("Fingering limit").selectOption("Up to 2 fingers");
  await button(page, ask).click();
  await expect(page.locator(".listen")).toHaveCount(0);
  await context.setOffline(true);
  await button(page, "Allow all shapes").click();
  await expect(page.getByText("Local suggestions")).toBeVisible();
  await button(page, "Listen to D").click();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await button(page, "Reject").click();
  await expect(page.locator(".bar")).toHaveCount(3);
});

test("a response after an edit cannot replace the new score", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/teacher", async (route) => {
    await gate;
    await route.fulfill({
      json: lesson(turn(example(), "Guide", "All shapes", "")),
    });
  });
  await button(page, ask).click();
  await expect(page.getByText(/Finding endings/)).toBeVisible();
  await button(page, "Play").click();
  await expect(page.locator(".now")).toHaveText("Bar 1");
  await button(page, "A").click();
  release();
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G", "A"]);
  await expect(page.locator(".listen")).toHaveCount(0);
});

test("deadline falls back locally while ordinary playback remains available", async ({
  page,
}) => {
  await page.evaluate(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => timeout(ms === 20000 ? 25 : ms);
  });
  await page.route("**/api/teacher", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.abort();
  });
  await button(page, ask).click();
  await expect(page.getByText("Local suggestions")).toBeVisible();
  await button(page, "Play").click();
  await expect(page.locator(".now")).toHaveText("Bar 1");
});
