import { pageName } from "./pages";
import { useRef, type ReactNode } from "react";
import { Brand } from "./Brand";
import { Icon } from "./Icon";
import type { Snapshot } from "./types";

export function Header({
  children,
  watchSplit,
  disabled,
  running,
  connected,
  status,
  onHelp,
}: {
  children?: ReactNode;
  watchSplit: () => void;
  disabled?: boolean;
  running?: boolean;
  connected?: boolean;
  status?: string;
  onHelp: () => void;
}) {
  const guide = useRef<HTMLDialogElement>(null);
  return (
    <header className="lab-header">
      <div className="lab-header-inner">
        <Brand href={status ? "/" : "#workspace"} label="WALnut workspace" />
        {children ?? (
          <span className="lab-tagline">Rust database inspector</span>
        )}
        <div className="lab-status-chip">
          {status ? (
            <span className={connected ? "is-connected" : ""} role="status">
              {status}
            </span>
          ) : (
            <span className="recording-label">
              <Icon name="camera" size={16} /> Read only
            </span>
          )}
          <button
            className="watch-split"
            aria-label="Watch a page split"
            disabled={disabled}
            onClick={watchSplit}
            title="Play a recorded split on a disposable database"
          >
            <Icon name="play" size={14} />
            <span>{running ? "Capturing…" : "Watch a page split"}</span>
            <span className="short-watch">
              {running ? "Running…" : "Watch split"}
            </span>
          </button>
          <button
            className="guide-button"
            onClick={() => {
              onHelp();
              guide.current?.showModal();
            }}
            aria-label="Inspector guide"
            title="Inspector guide"
          >
            <Icon name="book" size={19} />
            <span>Guide</span>
          </button>
        </div>
      </div>
      <dialog
        ref={guide}
        className="lab-dialog guide"
        aria-labelledby="guide-title"
      >
        <header>
          <h2 id="guide-title">Reading WALnut</h2>
          <button
            className="close-dialog"
            onClick={() => guide.current?.close()}
            aria-label="Close guide"
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="guide-content">
          <p>
            WALnut stores keys and values in a B+ tree. Each box is a 4 KB page.
            The root directs a lookup to a leaf, where the record lives. A
            single leaf can also be the root.
          </p>
          <h3>Where does a write go?</h3>
          <ol>
            <li>
              <Icon name="memory" />
              <div>
                <b>Memory</b> holds staged writes. Reads still see the previous
                commit.
              </div>
            </li>
            <li>
              <Icon name="log" />
              <div>
                <b>Write-ahead log (WAL)</b> stores the committed pages.
                Acknowledgment follows sync and verification. Recovery can
                replay a whole transaction after a process stops.
              </div>
            </li>
            <li>
              <Icon name="database" />
              <div>
                <b>Main file</b> catches up at checkpoint. The engine verifies
                the written pages before clearing the log.
              </div>
            </li>
          </ol>
          <h3>Explore the evidence</h3>
          <p>
            Select a page to see its records or routing. The cyan outline
            follows your selection. Open <b>Raw bytes</b> to compare the page
            with its last checkpoint.
          </p>
          <p>
            In a recording, choose <b>Compare steps</b> to check the bytes and
            track keys across pages. Playback is read only. While the workspace
            has focus, use <kbd>←</kbd> <kbd>→</kbd> to step and{" "}
            <kbd>Space</kbd> to play or pause.
          </p>
        </div>
      </dialog>
    </header>
  );
}

const pad = (value?: number) =>
  value == null ? "—" : String(value).padStart(2, "0");
export function Metrics({
  snapshot,
  recorded,
}: {
  snapshot: Snapshot | null;
  recorded: boolean;
}) {
  return (
    <dl
      className="lab-metrics"
      aria-label={
        recorded ? "Recorded frame statistics" : "Live database statistics"
      }
    >
      <div>
        <dt>Records</dt>
        <dd data-testid="record-count">{pad(snapshot?.record_count)}</dd>
      </div>
      <div>
        <dt>Node pages</dt>
        <dd data-testid="page-count">{pad(snapshot?.page_count)}</dd>
      </div>
      <div>
        <dt>Height</dt>
        <dd data-testid="tree-height">
          {snapshot ? (
            <>
              {snapshot.tree_height}{" "}
              <em>{snapshot.tree_height === 1 ? "level" : "levels"}</em>
            </>
          ) : (
            "—"
          )}
        </dd>
      </div>
      <div>
        <dt>Root</dt>
        <dd data-testid="root-page">
          {snapshot ? pageName(snapshot.root_page_id) : "—"}
        </dd>
      </div>
      <div>
        <dt>Generation</dt>
        <dd data-testid="generation">{pad(snapshot?.generation)}</dd>
      </div>
    </dl>
  );
}
