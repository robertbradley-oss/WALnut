<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/walnut-lockup-dark.svg">
    <img src="public/brand/walnut-lockup-light.svg" alt="WALnut" width="320">
  </picture>
</h1>

**A tiny database with its internals on display.**

Follow two writes through a B+ tree split, a committed write-ahead log, and recovery after process termination. WALnut is a Rust key/value database with a live inspector and a portable replay of real engine runs. Every page, log entry, and hex byte comes from the engine.

[![A split moves one record from P001 to P002 and adds two new records. The log holds generation 2 while the main file holds generation 1.](docs/media/inspector/split.png)](docs/media/inspector/walnut-demo.webm)

**[Watch the 30-second walkthrough](docs/media/inspector/walnut-demo.webm)** · [Build the offline demo](docs/replay.md) · [Engineering case study](docs/case-study.md) · [Measured performance](docs/performance.md)

Start with **Watch a page split**. Pause at **Commit** and open **Compare steps**. One existing key moved to the new leaf. Choose it to see exactly where its bytes landed.

In the live inspector, a **GET** highlights the path from the root to the leaf. The record list and byte layout follow the selection.

![A live lookup for catalog/walnut follows a three-page route to the selected record and its byte range.](docs/media/inspector/live.png)

### Reading it

The same colours follow each write through the inspector.

| Colour    | Where the data is                                      |
| --------- | ------------------------------------------------------ |
| **Amber** | Staged in memory. Not durable, invisible to reads.     |
| **Green** | Committed. Synced and verified in the write-ahead log. |
| **Blue**  | Checkpointed. At rest in the main database file.       |
| **Cyan**  | The page, record or route you are inspecting.          |
| **Red**   | A stopped process, a rejected command, a broken file.  |

## Try it

**Explore offline.** [Build the self-contained demo](docs/replay.md) and open `dist-demo/index.html`. You can compare any two steps in a recording without starting the server.

In the [recorded crash lab](https://robertbradley-oss.github.io/WALnut/#crash-lab), pick any two of 13 stops for either split. Select a recovered tree to see the worker receipt. The local lab runs fresh trials.

The [published demo](https://robertbradley-oss.github.io/WALnut/) and [v0.1.0 download](https://github.com/robertbradley-oss/WALnut/releases/tag/v0.1.0) are separate snapshots. Build from this checkout for the live database and fresh crash trials.

**Run the engine.** Install **Node 24.19.0**, **Rust 1.98.1** and a native linker such as MSVC Build Tools on Windows or a C toolchain on Linux.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. This starts the Rust engine and React inspector, creates `data/walnut-v3.db` and its companion WAL if absent, and preserves existing records. Stop both with Ctrl+C. One process owns a database at a time.

For the production build served by Rust:

```sh
npm run build
npm start
```

Open **http://127.0.0.1:7878**. [Full CLI and inspector guide →](docs/usage.md)

## Three ways inside

Choose **Guided stories** in the live inspector and **Run story**, or choose a scenario in the portable replay. Each scenario uses a synthetic, disposable database.

| Story                   | What to inspect                                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **A page splits**       | Two staged puts turn one leaf into two leaves and a root, committed together.                                        |
| **A commit survives**   | A real child process is terminated after commit. A new engine restores the same five records and split from the WAL. |
| **The file catches up** | A checkpoint copies changed pages to the main file. The WAL returns to its 64-byte header.                           |

Step with the arrow keys or play and pause with Space while the workspace has focus. Open **Compare steps** at **Recover** to compare the acknowledged and reopened page images. The middle column tracks committed bytes. The right column tracks the main file independently.

[![Comparing a staged batch and the committed split. The metadata and original leaf changed, two pages were added, and the main file is unchanged.](docs/media/inspector/comparison.png)](docs/replay.md)

In **Live database**, choose **Open crash lab** → **Run both stops** to compare the recovered trees before and after commit. Select a tree to inspect its keys. Try **After log sync** against **After commit** to see a write survive without a reply. **Compare all 13 stops** runs the same write on 13 separate disposable databases. The [inspector guide](docs/usage.md) explains how to read the results.

## Under the hood

- **A B+ tree built here:** 4 KB pages, exact separators, linked leaves, byte-based splits, cascading root changes, point lookups, and ordered scans.
- **Atomic recovery:** complete changed-page images and root/allocation metadata in a checksummed redo log; sync and read-back before commit acknowledgment.
- **Failures you can reproduce:** short writes, failed syncs, interrupted checkpoint/reset, corrupt input, real process termination, and generated workloads checked against an independent ordered map.
- **An inspectable engine:** verified page bytes, actual search paths, write/log/checkpoint state, captured process receipts, and tracing you can turn off. A page map carries every allocated page — all 1,024 at the limit — in one tab stop.
- **Portable evidence:** one HTML replay with three real recordings, source revision, build hash, and retained license notices.

The subtle case: a successful checkpoint can leave an obsolete, valid WAL prefix after a failed reset. Recovery must make the _next_ commit safe too. [Read the worked example and regression test](docs/case-study.md).

### Bounds and guarantees

Keys are 1–64 UTF-8 bytes; values are 0–1,024 bytes. Batches contain 1–64 puts. The tree is bounded to 1,024 node pages plus metadata and stays in memory. Writes plan a copy-on-write candidate that shares every untouched page, then verify the pages they changed before any I/O; checkpoints are manual. There is no deletion, SQL, replication, or concurrent writer.

Acknowledged commits recover whole under the [documented failure contract](docs/tree-contract.md). A valid commit whose reply was interrupted may also survive. Tests cover process termination and modeled storage failures; they do not establish physical power-loss survival on every device/filesystem. CRC32 detects accidental corruption, not tampering.

### Measured, with context

At 1,792 records on the documented Windows machine, tracing-off median point reads were about **0.4 µs**. Incremental commit verification then cut a write's CPU preparation from **3.8 ms to 42 µs**; on a Linux container a durable single-record update fell from **5.0 ms to 0.3 ms** and costs about the same at 128 or 1,792 records. Checkpoints now write only changed pages: after 16 updates, **10.8 ms became 1.4 ms**. Reads use the resident tree; writes include the normal sync/read-back path. These are different workloads, not a database comparison. [Method, latency distributions, hardware, raw samples, and tracing overhead →](docs/performance.md)

## Verify and reproduce

```sh
npm run browser:install
npm run check
npm run test:core
npm run test:e2e
npm run test:replay
```

Linux browser setup may need `node scripts/browser.mjs install --with-deps chromium`. Tests use disposable files under `work/`. The [release verification](docs/release-candidate.md) distinguishes current checks, earlier platform evidence, and visitor feedback.

```sh
npm run benchmark          # Engine measurements with raw samples
npm run profile:inspector  # Large-tree rendering and interaction profile
npm run build:demo         # Self-contained browser recording
npm run release:prepare    # Versioned local artifacts from clean source
```

## Read the implementation

| Start here                                          | Then inspect                                                                                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                | [Storage boundary](crates/walnut-core/src/storage.rs), [engine](crates/walnut-core/src/engine.rs), [B+ tree](crates/walnut-core/src/tree.rs) |
| [Tree and recovery contract](docs/tree-contract.md) | [WAL](crates/walnut-core/src/wal.rs), [recovery tests](crates/walnut-core/tests/tree_recovery.rs)                                            |
| [File and event formats](docs/file-format.md)       | [Page codec](crates/walnut-core/src/page.rs), [CLI and local bridge](crates/walnut-cli/src/main.rs)                                          |
| [Portable replay](docs/replay.md)                   | [Story capture](crates/walnut-cli/src/story.rs), [viewer](src/ReplayApp.tsx), [browser checks](replay/replay.spec.ts)                        |
| [Gameplan](GAMEPLAN.md)                             | [Roadmap and Astra reasoning levels](ROADMAP.md), [release preparation](docs/release.md)                                                     |

MIT licensed. A local learning and portfolio project with explicit limits, real files, and inspectable failure behavior.
