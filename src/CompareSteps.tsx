import { useRef, useState } from "react";
import type { RecordedStory, StoryFrame } from "./types";
import { byteChanges, indexRecords, pageName, shortKey } from "./pages";
import { Icon } from "./Icon";
import "./compare.css";

function compareFrames(a: StoryFrame, b: StoryFrame) {
  const left = new Map(a.capture.pages.map((p) => [p.page_id, p]));
  const right = new Map(b.capture.pages.map((p) => [p.page_id, p]));
  const pages = [...new Set([...left.keys(), ...right.keys()])]
    .sort((a, b) => a - b)
    .map((id) => {
      const old = left.get(id),
        next = right.get(id);
      const diff = old && next ? byteChanges(old.bytes, next.bytes) : null;
      const file =
        old?.checkpoint_bytes && next?.checkpoint_bytes
          ? byteChanges(old.checkpoint_bytes, next.checkpoint_bytes).total
          : !old?.checkpoint_bytes && !next?.checkpoint_bytes
            ? null
            : next?.checkpoint_bytes
              ? "Added"
              : "Removed";
      return { id, old, next, diff, file };
    });
  const start = indexRecords(a.capture.pages),
    end = indexRecords(b.capture.pages);
  const records = [...new Set([...start.keys(), ...end.keys()])].map((key) => {
    const old = start.get(key),
      next = end.get(key);
    const state = !old
      ? "Added"
      : !next
        ? "Removed"
        : old.record.value !== next.record.value
          ? "Updated"
          : old.page !== next.page
            ? "Moved"
            : "Unchanged";
    return { key, old, next, state };
  });
  return { pages, records };
}

type Props = {
  story: RecordedStory;
  index: number;
  disabled: boolean;
  pause: () => void;
  onInspect: (step: number, id: number, key: string) => void;
};
const number = (value: number) => value.toLocaleString("en-US");
export function CompareSteps({
  story,
  index,
  disabled,
  pause,
  onInspect,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pair, setPair] = useState<[number, number] | null>(null);
  function open() {
    pause();
    const commit = story.frames.findIndex((f) => f.kind === "committed");
    const end = index === 0 ? commit : index;
    const start =
      index === 0
        ? 0
        : story.frames[end].kind === "recovered"
          ? commit
          : end - 1;
    setPair([start, end]);
    dialog.current?.showModal();
  }
  return (
    <>
      <button className="compare-trigger" disabled={disabled} onClick={open}>
        <Icon name="compare" size={16} />
        Compare steps
        <Icon name="right" size={15} />
      </button>
      <dialog
        ref={dialog}
        className="lab-dialog compare"
        aria-labelledby="compare-title"
        onClose={() => setPair(null)}
      >
        <header>
          <h2 id="compare-title">Compare steps</h2>
          <button
            className="close-dialog"
            aria-label="Close comparison"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </header>
        {pair && (
          <Comparison
            story={story}
            pair={pair}
            change={setPair}
            inspect={(step, id, key) => {
              dialog.current?.close();
              onInspect(step, id, key);
              requestAnimationFrame(() =>
                document.getElementById("inspect-title")?.focus(),
              );
            }}
          />
        )}
      </dialog>
    </>
  );
}

function Comparison({
  story,
  pair,
  change,
  inspect,
}: {
  story: RecordedStory;
  pair: [number, number];
  change: (p: [number, number]) => void;
  inspect: Props["onInspect"];
}) {
  const [from, to] = pair,
    a = story.frames[from],
    b = story.frames[to];
  const { pages, records } = compareFrames(a, b);
  const changed = pages.filter((p) => p.diff?.total !== 0);
  const bytes = pages.reduce((sum, p) => sum + (p.next?.bytes.length ?? 0), 0);
  const old = a.capture.snapshot,
    current = b.capture.snapshot;
  return (
    <div className="compare-body">
      <div className="compare-pickers">
        {(["From step", "To step"] as const).map((label, column) => (
          <label className="kicker" key={label}>
            {label}
            <select
              aria-label={label}
              value={pair[column]}
              onChange={(event) => {
                const value = Number(event.target.value);
                change(column === 0 ? [value, to] : [from, value]);
              }}
            >
              {story.frames.map((frame, i) => (
                <option
                  key={frame.id}
                  value={i}
                  disabled={column === 0 ? i >= to : i <= from}
                >
                  {i + 1} · {frame.title}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {(a.kind === "crashed" || b.kind === "crashed") && (
        <p className="comparison-warning">
          The stopped step shows the last capture before termination. Only the
          reopened engine can confirm recovery.
        </p>
      )}
      <h3 role="status">
        {changed.length
          ? `${changed.length} of ${pages.length} committed page images differ`
          : `All ${number(bytes)} committed bytes match`}
      </h3>
      <p className="compare-stats">
        {old.record_count} → {current.record_count} records ·{" "}
        {old.staged.length} → {current.staged.length} staged · WAL{" "}
        {number(old.wal_bytes)} → {number(current.wal_bytes)} B
      </p>
      <div className="compare-head kicker">
        <span>Page</span>
        <span>Committed</span>
        <span>Main file</span>
      </div>
      {pages.map(({ id, old, next, diff, file }) => (
        <button
          key={id}
          className="compare-row"
          onClick={() => inspect(next ? to : from, id, "")}
          aria-label={`Inspect ${pageName(id)} at step ${(next ? to : from) + 1}`}
        >
          <span>
            {pageName(id)} <small>{(next ?? old)?.page_kind}</small>
          </span>
          <span data-changed={diff?.total !== 0 || undefined}>
            {diff
              ? diff.total
                ? `${number(diff.total)} B differ`
                : "Identical"
              : next
                ? "Added"
                : "Removed"}
            {diff && (
              <span className="diff-band" aria-hidden="true">
                {diff.blocks.map((count, i) => (
                  <i key={i} data-active={count > 0 || undefined} />
                ))}
              </span>
            )}
          </span>
          <span>
            {file === null
              ? "No image"
              : typeof file === "number"
                ? file
                  ? `${number(file)} B differ`
                  : "Identical"
                : file}
            <Icon name="right" size={14} />
          </span>
        </button>
      ))}
      <p className="compare-note">
        Each mark covers 256 bytes. A bright mark means at least one byte
        differs. Select a row to inspect that page at the later step.
      </p>
      <h3>Record locations</h3>
      {records.map(({ key, old, next, state }) => (
        <button
          className="compare-record"
          key={key}
          onClick={() => inspect(next ? to : from, (next ?? old)!.page, key)}
          title={key}
        >
          <span>{shortKey(key)}</span>
          <span>
            {old ? pageName(old.page) : "—"} →{" "}
            {next ? pageName(next.page) : "—"}
          </span>
          <span data-changed={state !== "Unchanged" || undefined}>
            {state}
            <Icon name="right" size={14} />
          </span>
        </button>
      ))}
    </div>
  );
}
