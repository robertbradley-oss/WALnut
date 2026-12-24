# Portable recorded demo

The demo is one HTML file containing the React viewer, fonts, icon, license notices, and three complete recordings from the Rust engine. It works from disk or at a nested path on a static host. It needs no API, account, paid runtime, CDN, or database process.

```sh
npm ci
npm run build:demo
```

Open `dist-demo/index.html` directly, or run `npm run preview:demo` and visit **http://127.0.0.1:7879**. The preview only serves that file.

## What is recorded

`scripts/build-demo.mjs` builds the release engine and invokes the existing `story` command once for each scenario in a new disposable directory:

| Recording           | Observable result                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| A page splits       | 3 → 5 records, 1 → 3 node pages, height 1 → 2; two puts and all split metadata commit together.                         |
| A commit survives   | The worker acknowledges the split, is terminated and reaped, then a new engine recovers the same five records and tree. |
| The file catches up | The main file advances to generation 2; the WAL shrinks to its 64-byte identity header; reopen preserves the tree.      |

Frames contain verified snapshots and every page's captured committed/checkpoint bytes. The stopped-process frame deliberately holds the last verified capture. These are completed-operation snapshots, not samples of every intermediate disk write. Playback speed controls viewing time, not measured engine latency.

The export changes only the machine-specific database paths to recording-relative labels. Run IDs, session IDs, worker receipts, workload, page bytes, and events stay intact. Raw local source files remain under the printed `work/replay-export-*` directory.

## Compare crash stops

Choose **Compare crash stops** or open the viewer at `#crash-lab`. Pick a first split or root split, then two different points in the write. Select either tree for the worker receipt. Try **After log sync** and **After commit** to compare identical recovered records when only one caller received a reply.

The exporter runs `walnut lab` in a separate disposable database for each of 13 stops per workload. It replaces local paths in the 26 receipts. The viewer validates each receipt against its workload and expected stop before offering comparisons. Changing a selection reads the captured results. Use the [live lab](usage.md) to run new trials. These are process stops and cannot establish survival of a physical power failure.

## Compare two steps

Choose **Compare steps** in the playback controls. Pick a start and an end to compare the same page ID across captures. Each mark covers a 256-byte block of the committed page. The main-file column compares checkpoint images separately. When both steps lack a checkpoint image, the main-file column reads **No image**. Selecting a record takes you to its location at the later step.

In **A commit survives**, select **Recover** (step 4), then open **Compare steps**. The default comparison uses the acknowledged commit and the reopened engine. Four 4,096-byte pages match, including metadata. The stopped step reuses the last pre-termination capture and cannot establish what survived.

## Source identity and integrity

The embedded bundle and `manifest.json` identify the package version, Git revision, dirty-source flag, capture time, platform, and engine executable SHA256. The manifest records each export file's length and SHA256. Capture IDs, process IDs, and times vary between runs; reproduction means the same validated operations and outcomes, not identical output bytes.

`src/ReplayApp.tsx` validates metadata and the existing story protocol before rendering. `src/replay-main.tsx` is a separate entry point from the live workbench. It has no engine command or polling path. An embedded Content Security Policy denies network connections and form submissions. A malformed recording gets an explicit error screen.

`npm run test:replay` checks all scenarios against their captured statistics and the first 256 bytes of **every page at every frame**, including checkpoint bytes where present. It also checks disk/offline operation, nested static URLs, keyboard playback, mobile/tablet widths, and damaged recordings.

## Media

`npm run record:demo` records the standalone viewer in Chromium, then trims the recording to 30 seconds. It uses the Chromium and FFmpeg installation from `npm run browser:install`. Set `FFMPEG` to select a compatible executable.

The [walkthrough](media/inspector/walnut-demo.webm) follows the split, a moved key, process termination, recovery, checkpoint and byte inspection. The command writes `walnut-demo.webm`, `split.png` and `comparison.png` under `docs/media/inspector/`. Earlier media remain in `docs/media/`.

After refreshing the video, run `npm run build:demo` again to copy it to `dist-demo/walnut-demo.webm` and include its hash in the manifest. The HTML file works independently of the video.
