import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ReplayBundle } from "../src/ReplayApp";

const file = resolve("dist-demo/index.html");
const html = readFileSync(file, "utf8");
const bundle: ReplayBundle = JSON.parse(
  readFileSync(resolve("dist-demo/recordings.json"), "utf8"),
);
const hex = (bytes: number[]) =>
  bytes.map((byte) => byte.toString(16).padStart(2, "0").toUpperCase());

for (const story of bundle.stories) {
  test(`${story.scenario}: offline frames, metadata and page bytes match engine captures`, async ({
    page,
    context,
  }) => {
    const requests: string[] = [],
      errors: string[] = [];
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await context.setOffline(true);
    await page.goto(`${pathToFileURL(file).href}#${story.scenario}`);
    await expect(
      page.getByRole("button", { name: "Run story", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Commit batch", exact: true }),
    ).toHaveCount(0);
    for (let i = 0; i < story.frames.length; i++) {
      const frame = story.frames[i],
        state = frame.capture.snapshot;
      await page
        .getByRole("button", {
          name: `Step ${i + 1}: ${frame.title}`,
          exact: true,
        })
        .click();
      await expect(page.getByTestId("record-count")).toHaveText(
        String(state.record_count).padStart(2, "0"),
      );
      await expect(page.getByTestId("page-count")).toHaveText(
        String(state.page_count).padStart(2, "0"),
      );
      await expect(page.getByTestId("generation")).toHaveText(
        String(state.generation).padStart(2, "0"),
      );
      await expect(page.getByTestId("staged-count")).toHaveText(
        String(state.staged.length),
      );
      await expect(page.getByTestId("checkpoint-generation")).toHaveText(
        String(state.checkpoint_generation),
      );
      await expect(
        page.getByRole("region", { name: "Current story step" }),
      ).toContainText(frame.explanation);
      if (frame.kind === "crashed")
        await expect(page.locator(".story-stopped")).toHaveText(
          "Process stopped · last captured state",
        );
      const disclosure = page.locator(".inspect-hex");
      if ((await disclosure.getAttribute("open")) === null)
        await disclosure.locator("summary").click();
      for (const captured of frame.capture.pages) {
        await page
          .getByRole("combobox", { name: "PAGE EXPLORER", exact: true })
          .selectOption(String(captured.page_id));
        await page
          .getByRole("button", { name: /^Committed page · gen/ })
          .click();
        const cells = page
          .getByRole("table", { name: "Encoded page bytes" })
          .locator("tbody td:not(.ascii)");
        await expect(cells).toHaveText(hex(captured.bytes.slice(0, 256)));
        const checkpoint = page.getByRole("button", {
          name: /^Checkpoint page ·/,
        });
        if (captured.checkpoint_bytes) {
          await checkpoint.click();
          await expect(cells).toHaveText(
            hex(captured.checkpoint_bytes.slice(0, 256)),
          );
        } else await expect(checkpoint).toBeDisabled();
      }
    }
    await page.locator(".replay-provenance > summary").click();
    await expect(page.locator(".replay-provenance")).toContainText(
      bundle.source.revision,
    );
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("offline first experiment links WAL images without retaining a selection across frames", async ({
  page,
}) => {
  await page.goto(pathToFileURL(file).href + "#checkpoint");
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.getByRole("button", { name: "Watch a page split" }).click();
  await expect(page).toHaveURL(/#split$/);
  await expect(page.locator(".player-state")).toContainText("PLAYING");
  await page.getByRole("button", { name: /^Step 3:/ }).click();
  await expect(
    page.getByLabel("Changes since previous operation"),
  ).toContainText("Records +2");
  await page
    .getByRole("button", { name: /^Transaction generation 2,/ })
    .click();
  await expect(page.locator(".canvas-page[data-log]")).toHaveCount(3);
  await page.getByRole("button", { name: /^Step 1:/ }).click();
  await page.getByRole("button", { name: /^Step 3:/ }).click();
  await expect(page.locator(".canvas-page[data-log]")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Inspect leaf page 2", exact: true })
    .click();
  await page.locator(".inspect-record").first().click();
  await page.getByRole("button", { name: "Show selected bytes" }).click();
  const captured = bundle.stories
    .find((story) => story.scenario === "split")!
    .frames[2].capture.pages.find((page) => page.page_id === 2)!;
  await expect(page.locator(".hex-table .key-byte")).toHaveCount(
    captured.records[0].key_length,
  );
  await page.getByRole("button", { name: /01 A page splits/ }).click();
  await page.getByRole("button", { name: /^Step 1:/ }).click();
  await page.locator(".inspect-record").first().click();
  await page.getByRole("button", { name: /Checkpoint page · gen/ }).click();
  await page.getByRole("button", { name: "Show selected bytes" }).click();
  await expect(
    page.getByRole("button", { name: /Committed page · gen/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /03 The file catches up/ }).click();
  await page.getByRole("button", { name: /^Step 3:/ }).click();
  await expect(page.locator(".canvas-page[data-log]")).toHaveCount(0);
  await expect(page.getByLabel("Page and log relationship")).toContainText(
    "Not in the retained log",
  );
  await expect(
    page.getByLabel("Changes since previous operation"),
  ).toContainText("Records +0");
  await expect(
    page.getByLabel("Changes since previous operation"),
  ).toContainText("Gen 2 unchanged");
  expect(requests).toEqual([]);
});

test("portable routes, keyboard playback and responsive page exploration", async ({
  page,
}) => {
  await page.goto(pathToFileURL(file).href);
  await page.getByRole("button", { name: /02 A commit survives/ }).click();
  await expect(page).toHaveURL(/#recovery$/);
  await expect(
    page.getByRole("button", { name: "Previous step" }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Speed", exact: true })
    .selectOption("2");
  const play = page.getByRole("button", {
    name: "Play recording",
    exact: true,
  });
  await play.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".player-state")).toContainText("2/5", {
    timeout: 5000,
  });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.locator(".player-state")).toContainText("PAUSED");
  // Playback may pass step 2 before the pause lands on a slow runner; return
  // to it so the next step is always the stopped process.
  await page.getByRole("button", { name: /^Step 2:/ }).click();
  await expect(page.locator(".player-state")).toContainText("2/5");
  await page.getByRole("button", { name: "Next step" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".story-stopped")).toBeVisible();
  await page.getByRole("button", { name: "Reset recording" }).click();
  await expect(page.locator(".player-state")).toContainText("1/5");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /01 A page splits/ }).click();
  await page.getByRole("button", { name: /^Step 3:/ }).click();
  for (const width of [1440, 1100, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    const leaf = page.getByRole("button", {
      name: "Inspect leaf page 2",
      exact: true,
    });
    await leaf.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("combobox", { name: "PAGE EXPLORER", exact: true }),
    ).toHaveValue("2");
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect(
      page.getByRole("status", { name: "Tree zoom" }),
    ).not.toHaveText("100%");
    await page.getByRole("button", { name: "Fit", exact: true }).click();
  }
});

test("self-contained export works at a nested static URL", async ({ page }) => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url!);
    if (req.url !== "/projects/walnut/demo.html") {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await page.goto(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/projects/walnut/demo.html`,
    );
    await page.getByRole("button", { name: /03 The file catches up/ }).click();
    await page.getByRole("button", { name: /^Step 3:/ }).click();
    await expect(page.getByTestId("wal-bytes")).toHaveText("64 B on disk");
    expect(requests).toEqual(["/projects/walnut/demo.html"]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("damaged and unsupported embedded recordings fail visibly without network fallback", async ({
  page,
}, info) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  for (const [name, data] of [
    ["incomplete-stops", { ...bundle, stops: bundle.stops!.slice(1) }],
    [
      "misplaced-stop",
      {
        ...bundle,
        stops: bundle.stops!.map((r, i) => (i === 1 ? bundle.stops![0] : r)),
      },
    ],
    ["unsupported", { ...bundle, schema_version: 99 }],
    [
      "missing-page",
      {
        ...bundle,
        stories: bundle.stories.map((story, i) =>
          i
            ? story
            : {
                ...story,
                frames: story.frames.map((frame, j) =>
                  j
                    ? frame
                    : { ...frame, capture: { ...frame.capture, pages: [] } },
                ),
              },
        ),
      },
    ],
    [
      "duplicate-story",
      {
        ...bundle,
        stories: [bundle.stories[0], bundle.stories[0], bundle.stories[2]],
      },
    ],
  ] as const) {
    const path = info.outputPath(`${name}.html`);
    writeFileSync(
      path,
      html.replace(
        /(<script id="walnut-recordings" type="application\/json">)[\s\S]*?(<\/script>)/,
        (_match, start, end) =>
          `${start}${JSON.stringify(data).replace(/</g, "\\u003c")}${end}`,
      ),
    );
    await page.goto(pathToFileURL(path).href);
    await expect(page.getByRole("alert")).toContainText(
      "This recording could not be loaded.",
    );
    await expect(page.getByRole("button")).toHaveCount(0);
  }
  expect(requests).toEqual([]);
});

test("compare images, trace a moved key and jump to changed checkpoint bytes offline", async ({
  page,
  context,
}, info) => {
  await context.setOffline(true);
  const frames = bundle.stories.find((s) => s.scenario === "split")!.frames;
  await page.goto(pathToFileURL(file).href);
  const compare = page.getByRole("button", { name: "Compare steps" });
  await compare.click();
  const dialog = page.getByRole("dialog", { name: "Compare steps" });
  await expect(dialog.getByLabel("From step")).toHaveValue("0");
  await expect(dialog.getByLabel("To step")).toHaveValue("2");
  const first = frames[0].capture.pages[1],
    after = frames[2].capture.pages[1];
  const differences = after.bytes.filter((b, i) => b !== first.bytes[i]).length;
  await expect(dialog.locator(".compare-row").nth(1)).toContainText(
    `${differences.toLocaleString("en-US")} B differ`,
  );
  await expect(
    dialog.locator(".compare-record").filter({ hasText: "Added" }),
  ).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("comparison.png") });
  await dialog.locator(".compare-record").filter({ hasText: "Moved" }).click();
  await expect(page.getByLabel("PAGE EXPLORER")).toHaveValue("2");
  await expect(
    page.locator(".inspect-record[aria-pressed=true] strong"),
  ).toHaveText(first.records[2].key);
  await expect(page.locator("#inspect-title")).toBeFocused();
  await page.locator(".inspect-hex summary").click();
  await expect(page.locator(".byte-diff")).toContainText("no checkpoint image");
  await page.getByLabel("PAGE EXPLORER").selectOption("1");
  await expect(page.locator(".byte-diff")).toContainText(
    `${differences.toLocaleString("en-US")} bytes differ`,
  );
  const blocks = page.locator(".byte-blocks button");
  await expect(blocks).toHaveCount(16);
  for (let i = 0; i < 16; i++) {
    const count = after.bytes
      .slice(i * 256, (i + 1) * 256)
      .filter((b, j) => b !== first.bytes[i * 256 + j]).length;
    await blocks.nth(i).click();
    await expect(page.locator(".hex-table td[data-different]")).toHaveCount(
      count,
    );
  }
  await page.getByRole("button", { name: /^Checkpoint page ·/ }).click();
  await expect(
    page.locator(".byte-blocks button[aria-pressed=true]"),
  ).toHaveAttribute("aria-label", /^Bytes 3840/);
  await page.getByRole("button", { name: /02 A commit survives/ }).click();
  await page.getByRole("button", { name: /^Step 4:/ }).click();
  await compare.click();
  await expect(dialog.getByLabel("From step")).toHaveValue("1");
  await expect(dialog.getByRole("status")).toHaveText(
    "All 16,384 committed bytes match",
  );
  await dialog.getByLabel("From step").selectOption("2");
  await expect(dialog).toContainText("last capture before termination");
  await page.keyboard.press("Escape");
  await expect(compare).toBeFocused();
  await page.getByRole("button", { name: /03 The file catches up/ }).click();
  await page.getByRole("button", { name: /^Step 3:/ }).click();
  await compare.click();
  await expect(dialog.getByRole("status")).toContainText(
    "16,384 committed bytes match",
  );
  await expect(dialog.locator(".compare-row").nth(1)).toContainText(
    `${differences.toLocaleString("en-US")} B differ`,
  );
});

test("the transport stays in reach and keyboard shortcuts leave native controls alone", async ({
  page,
}) => {
  await page.goto(pathToFileURL(file).href);
  for (const width of [
    320, 375, 580, 581, 819, 820, 940, 1119, 1120, 1440, 1920,
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator(".timeline-play")).toBeInViewport();
    await expect(page.locator(".canvas-page")).toBeInViewport();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
  }
  await page.locator("#workspace").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".player-state")).toContainText("2/4");
  await page.getByLabel("Speed", { exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".player-state")).toContainText("2/4");
  await page.locator("#workspace").focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".player-state")).toContainText("PLAYING");
  await page.getByRole("button", { name: "Inspector guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(page.locator(".player-state")).toContainText("PAUSED · 2/4");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".player-state")).toContainText("1/4");
  await page.locator(".node-key").first().click();
  await expect(page.getByLabel("Selected record bytes")).toBeVisible();
});

test("compare recorded stops offline, including missing replies, both trees and both workloads", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await context.setOffline(true);
  expect(bundle.stops).toHaveLength(26);
  for (const r of bundle.stops!) {
    expect(r.database_path).toMatch(
      /^recordings\/(root|leaf)_split\/stop-\d+\.db$/,
    );
    expect(r.process_terminated).toBe(true);
  }
  await page.goto(pathToFileURL(file).href + "#crash-lab");
  const d = page.getByRole("dialog", { name: "Recorded crash lab" });
  await expect(d).toBeVisible();
  const earlier = d.getByLabel("Earlier stop");
  const later = d.getByLabel("Later stop");
  const trees = d.getByRole("region", { name: "Recovered trees" });
  const rows = trees.locator("tbody tr");
  await expect(rows.nth(2).locator("td")).toHaveText(["116", "118"]);
  await trees.getByRole("button", { name: /Before commit/ }).click();
  await expect(d.locator(".receipt-records")).toContainText("Absent");
  await earlier.selectOption("after_wal_sync");
  await expect(rows.nth(0).locator("td")).toHaveText(["No", "Yes"]);
  await expect(rows.nth(2).locator("td")).toHaveText(["118", "118"]);
  await expect(trees.getByRole("status")).toContainText("missing reply");
  await later.selectOption("after_reset_sync");
  await earlier.selectOption("after_commit_return");
  await expect(rows.nth(6).locator("td")).toHaveText(["1", "0"]);
  await d.getByLabel("Workload").selectOption("leaf_split");
  await earlier.selectOption("before_frame");
  await expect(rows.nth(2).locator("td")).toHaveText(["3", "5"]);
  await trees.getByRole("button", { name: /After log reset/ }).click();
  await d.getByText("Inspect the evidence").click();
  await expect(d.locator("pre")).toContainText(bundle.stops!.at(-1)!.run_id);
  for (const width of [1440, 860, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await d.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  await page.keyboard.press("Escape");
  const trigger = page.getByRole("button", { name: /Compare crash stops/ });
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(d).toBeVisible();
  await d.getByRole("button", { name: "Close crash lab" }).click();
  await expect(d).toBeHidden();
  expect(requests).toEqual([]);
});
