import type { Snapshot, WalFrame } from "./types";
import "./durability.css";

import { pageName } from "./pages";
import { Icon } from "./Icon";
const quantity = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

/**
 * Where the data lives right now: memory, log, file.
 *
 * A checkpoint clears the retained frames, so every transaction still in the
 * log is by definition one the main file does not have. That is the whole
 * meaning of "write-ahead", and the rail states it directly.
 */
export function DurabilityRail({
  snapshot,
  disabled,
  checkpoint,
  selectPage,
  selectedFrame,
  onSelectFrame,
}: {
  snapshot: Snapshot;
  disabled: boolean;
  checkpoint?: () => void;
  selectPage: (id: number) => void;
  selectedFrame?: WalFrame;
  onSelectFrame: (frame: WalFrame) => void;
}) {
  const frames = snapshot.wal_frames.slice(-6);
  if (selectedFrame && !frames.includes(selectedFrame))
    frames.unshift(selectedFrame);
  const frame =
    selectedFrame ??
    [...snapshot.wal_frames]
      .reverse()
      .find((item) => item.page_ids.includes(snapshot.page_id)) ??
    frames.at(-1);
  const ahead = snapshot.wal_frame_count;
  const staged = snapshot.staged.length;
  const receipt = snapshot.events.at(-1)?.written_page_ids;
  function pageLinks(ids: number[]) {
    return (
      <div className="rail-page-links">
        {ids.map((id) => (
          <button
            key={id}
            disabled={disabled}
            aria-pressed={id === snapshot.page_id}
            onClick={() => selectPage(id)}
            title={`Inspect ${pageName(id)} in the current snapshot`}
          >
            {pageName(id)} <i aria-hidden="true">↗</i>
          </button>
        ))}
      </div>
    );
  }

  return (
    <section className="rail" aria-labelledby="rail-title">
      <header className="rail-head">
        <div>
          <h2 id="rail-title">
            {snapshot.checkpoint_generation === null
              ? "The main file needs a repair checkpoint."
              : ahead === 0
                ? "The main file matches the last commit."
                : `The log holds ${quantity(ahead, "transaction")} the main file does not have.`}
          </h2>
        </div>
        {checkpoint && (
          <button
            className="rail-checkpoint"
            disabled={disabled}
            onClick={checkpoint}
            data-ready={ahead > 0 || undefined}
          >
            Checkpoint
            <i aria-hidden="true">→</i>
          </button>
        )}
      </header>

      <div className="rail-track">
        <div
          className="rail-zone"
          data-zone="memory"
          data-active={staged > 0 || undefined}
        >
          <h3>
            <Icon name="memory" size={17} />
            Memory
          </h3>
          <strong>
            <b data-testid="staged-count">{staged}</b> staged
          </strong>
          <small>{staged ? "Hidden from reads" : "Nothing pending"}</small>
        </div>
        <span className="rail-flow" aria-hidden="true">
          <Icon name="arrow" size={18} />
        </span>
        <div className="rail-zone" data-zone="log">
          <h3>
            <Icon name="log" size={17} />
            Write-ahead log
          </h3>
          <strong>
            Gen <b data-testid="committed-generation">{snapshot.generation}</b>{" "}
            committed
          </strong>
          <small data-testid="wal-bytes">
            {snapshot.wal_bytes.toLocaleString("en-US")} B on disk
          </small>
        </div>
        <span className="rail-flow" aria-hidden="true">
          <Icon name="arrow" size={18} />
        </span>
        <div className="rail-zone" data-zone="file">
          <h3>
            <Icon name="database" size={17} />
            Main file
          </h3>
          <strong>
            {snapshot.checkpoint_generation === null ? (
              "Needs repair"
            ) : (
              <>
                Gen{" "}
                <b data-testid="checkpoint-generation">
                  {snapshot.checkpoint_generation}
                </b>{" "}
                at rest
              </>
            )}
          </strong>
          <small>{snapshot.database_bytes.toLocaleString()} B on disk</small>
        </div>
      </div>
      {ahead > 0 && (
        <div
          className="rail-frames"
          role="group"
          aria-label="Committed log transactions"
        >
          <span className="kicker">Log</span>
          {snapshot.wal_frame_count > frames.length && (
            <span className="num" title="Earlier transactions">
              +{snapshot.wal_frame_count - frames.length}
            </span>
          )}
          {frames.map((item) => (
            <button
              key={item.generation}
              className="rail-frame"
              aria-pressed={item.generation === selectedFrame?.generation}
              data-linked={
                item.page_ids.includes(snapshot.page_id) || undefined
              }
              aria-description={
                item.page_ids.includes(snapshot.page_id)
                  ? `Contains an image of selected page ${snapshot.page_id}`
                  : undefined
              }
              aria-label={`Transaction generation ${item.generation}, ${quantity(item.operations, "put")}, committed and ahead of the main file`}
              disabled={disabled}
              onClick={() => onSelectFrame(item)}
            >
              <span>G{item.generation}</span>
              {frames.length <= 2 && (
                <span>{quantity(item.operations, "put")}</span>
              )}
              {item.page_ids.includes(snapshot.page_id) && (
                <small>{pageName(snapshot.page_id)}</small>
              )}
            </button>
          ))}
        </div>
      )}
      {frame ? (
        <details
          className="rail-detail"
          key={`${snapshot.database_id}:${frame.generation}:${!!selectedFrame}`}
          open={selectedFrame ? true : undefined}
        >
          <summary>
            <span className="num">Gen {frame.generation}</span>
            <i aria-hidden="true">·</i>
            <span className="num">{frame.length.toLocaleString()} B</span>
            <i aria-hidden="true">·</i>
            <span className="num">CRC32 {frame.checksum}</span>
            <i aria-hidden="true">·</i>
            <span>
              {quantity(frame.page_ids.length, "page image")}, root{" "}
              {pageName(frame.root_page_id)}, height {frame.tree_height}
            </span>
          </summary>
          <div className="rail-detail-body">
            {pageLinks(frame.page_ids)}
            <p>
              Written at log offset {frame.offset.toLocaleString()}. Page links
              open the page in the snapshot on screen. The engine stays at its
              current generation.
            </p>
          </div>
        </details>
      ) : receipt ? (
        <details className="rail-detail checkpoint-writes">
          <summary className="rail-clean">
            <Icon name="checkFile" size={16} />
            <span>
              Checkpoint wrote {quantity(receipt.length - 1, "node page")} and
              the metadata. {snapshot.wal_header_bytes} B remain in the log.
            </span>
          </summary>
          <div className="rail-detail-body">
            <p>Pages in write order. The engine wrote metadata (P000) last.</p>
            {pageLinks(receipt)}
          </div>
        </details>
      ) : (
        <p className="rail-clean">
          <Icon name="checkFile" size={16} />
          {snapshot.checkpoint_generation === null
            ? "The engine used the log to restore the tree."
            : `Only the ${snapshot.wal_header_bytes}-byte header remains in the log.`}
        </p>
      )}

      {snapshot.recovery.replayed_transactions > 0 && (
        <p className="rail-recovered">
          <span aria-hidden="true">↳</span> This open replayed{" "}
          <b>
            {quantity(snapshot.recovery.replayed_transactions, "transaction")}
          </b>{" "}
          from the log and discarded{" "}
          {snapshot.recovery.discarded_tail_bytes.toLocaleString()} incomplete
          tail bytes.
        </p>
      )}
    </section>
  );
}
