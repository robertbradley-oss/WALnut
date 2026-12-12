import { Icon } from "./Icon";
import { byteChanges, pageName, shortKey } from "./pages";
import { useEffect, useRef, useState } from "react";
import type { Snapshot, StoredRecord, WalFrame } from "./types";
import "./inspector.css";

const hex = (value: number, digits = 2) =>
  value.toString(16).padStart(digits, "0").toUpperCase();

/**
 * The selected page drawn to scale: header, every record span, free space.
 * Offsets and lengths come from the engine, so the picture and the hex view
 * below it describe the same bytes.
 */
function PageLayout({
  snapshot,
  selected,
  onSelect,
}: {
  snapshot: Snapshot;
  selected?: StoredRecord;
  onSelect: (key: string) => void;
}) {
  const width = 300;
  const height = 37;
  const scale = width / snapshot.page_size;
  const fill = snapshot.used_bytes / snapshot.page_size;
  return (
    <div className="page-map">
      <div className="page-map-head">
        <h3 className="kicker">Page layout</h3>
        <span className="num">{snapshot.page_size.toLocaleString()} B</span>
      </div>
      <svg
        viewBox={`0 0 ${width + 4} ${height + 12}`}
        role="img"
        aria-label={`Page ${snapshot.page_id}: ${snapshot.used_bytes} of ${snapshot.page_size} bytes used`}
      >
        <defs>
          <pattern
            id="page-free"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 6 6 0" stroke="var(--line-strong)" strokeWidth=".6" />
          </pattern>
        </defs>
        <rect
          x="2"
          y="5"
          width={width}
          height={height}
          rx="2"
          fill="url(#page-free)"
          stroke="var(--line-strong)"
        />
        <rect
          className="span-header"
          x="2"
          y="5"
          width={snapshot.header_size * scale}
          height={height}
        />
        {snapshot.page_kind === "internal" && (
          <rect
            className="span-routing"
            x={2 + snapshot.header_size * scale}
            y="5"
            width={(snapshot.used_bytes - snapshot.header_size) * scale}
            height={height}
          />
        )}
        {snapshot.records.map((record, index) => (
          <rect
            key={record.key}
            className="span-record"
            data-selected={record.key === selected?.key || undefined}
            data-alt={index % 2 === 1 || undefined}
            x={2 + record.offset * scale}
            y="5"
            width={Math.max(0.6, record.length * scale)}
            height={height}
            onClick={() => onSelect(record.key)}
          >
            <title>
              {record.key} · {record.length.toLocaleString()} bytes
            </title>
          </rect>
        ))}
        <line
          className="span-watermark"
          x1={2 + snapshot.used_bytes * scale}
          x2={2 + snapshot.used_bytes * scale}
          y1="1"
          y2={height + 10}
        />
      </svg>
      <div className="page-map-foot">
        <strong className="num" data-tight={fill > 0.82 || undefined}>
          {snapshot.used_bytes.toLocaleString()} of{" "}
          {snapshot.page_size.toLocaleString()} B used ·{" "}
          {Math.round(fill * 100)}%
        </strong>
      </div>
      <div className="page-map-legend">
        <span data-span="header">Header</span>
        <span data-span="record">
          {snapshot.page_kind === "internal" ? "Routing" : "Records"}
        </span>
        <span data-span="free">Free</span>
      </div>
    </div>
  );
}

function ByteView({
  snapshot,
  selected,
  focusToken,
}: {
  snapshot: Snapshot;
  selected?: StoredRecord;
  focusToken: number;
}) {
  const [start, setStart] = useState(0);
  const [requested, setRequested] = useState<"committed" | "checkpoint">(
    "committed",
  );
  const source = snapshot.checkpoint_bytes ? requested : "committed";
  const checkpointGeneration = snapshot.checkpoint_bytes
    ? new DataView(Uint8Array.from(snapshot.checkpoint_bytes).buffer)
        .getBigUint64(16, true)
        .toString()
    : null;
  const bytes =
    source === "checkpoint" && snapshot.checkpoint_bytes
      ? snapshot.checkpoint_bytes
      : snapshot.bytes;
  useEffect(() => {
    setStart(selected ? Math.floor(selected.offset / 256) * 256 : 0);
    setRequested("committed");
  }, [selected?.key, selected?.offset, snapshot.page_id, focusToken]);
  const changes = snapshot.checkpoint_bytes
    ? byteChanges(snapshot.checkpoint_bytes, snapshot.bytes)
    : null;
  const group = (offset: number) => {
    if (offset < snapshot.header_size) return "header-byte";
    if (
      source === "committed" &&
      selected &&
      offset >= selected.offset &&
      offset < selected.offset + selected.length
    ) {
      if (offset < selected.key_offset) return "length-byte";
      return offset < selected.value_offset ? "key-byte" : "value-byte";
    }
    return bytes[offset] ? "stored-byte" : "empty-byte";
  };
  return (
    <section className="byte-view" aria-labelledby="bytes-heading">
      <div className="byte-head">
        <h3 id="bytes-heading" className="kicker">
          Encoded bytes
        </h3>
        <span className="num">16 B / row</span>
      </div>
      <div className="byte-source" role="group" aria-label="Page byte source">
        <button
          aria-pressed={source === "committed"}
          onClick={() => setRequested("committed")}
        >
          Committed page · gen {snapshot.page_generation}
        </button>
        <button
          aria-pressed={source === "checkpoint"}
          disabled={!snapshot.checkpoint_bytes}
          onClick={() => setRequested("checkpoint")}
        >
          Checkpoint page ·{" "}
          {snapshot.checkpoint_bytes === null
            ? "unavailable"
            : `gen ${checkpointGeneration}`}
        </button>
      </div>
      <p className="byte-note">
        {source === "committed"
          ? "Verified committed page image. Select a record to locate its key and value."
          : `Verified main-file page at its last checkpoint. File offset ${(snapshot.header_size + snapshot.page_id * snapshot.page_size).toLocaleString()}.`}
      </p>
      <div
        className="byte-diff"
        role="group"
        aria-label="Checkpoint comparison"
      >
        <p>
          {changes
            ? changes.total
              ? `${changes.total.toLocaleString()} bytes differ from the checkpoint`
              : "Every byte matches the checkpoint"
            : snapshot.checkpoint_generation === null
              ? "No verified checkpoint available."
              : "This page has no checkpoint image yet."}
        </p>
        <div
          className="byte-blocks"
          role="group"
          aria-label="Jump to a 256-byte block"
        >
          {Array.from({ length: bytes.length / 256 }, (_, i) => {
            const diff = changes?.blocks[i];
            const label = `Bytes ${i * 256}–${(i + 1) * 256 - 1}${diff == null ? "" : ` · ${diff} different`}`;
            return (
              <button
                key={i}
                title={label}
                aria-label={label}
                aria-pressed={start === i * 256}
                data-different={!!diff || undefined}
                onClick={() => setStart(i * 256)}
              />
            );
          })}
        </div>
        {changes && changes.total > 0 && (
          <p className="byte-change-note">
            Underlined bytes differ. Select a bright block to jump.
          </p>
        )}
      </div>
      <div className="byte-scroll">
        <table className="hex-table" aria-label="Encoded page bytes">
          <thead>
            <tr>
              <th scope="col">OFF</th>
              {Array.from({ length: 16 }, (_, index) => (
                <th scope="col" key={index}>
                  {hex(index)}
                </th>
              ))}
              <th scope="col" className="ascii">
                TEXT
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 16 }, (_, row) => {
              const offset = start + row * 16;
              return (
                <tr key={offset}>
                  <th scope="row">{hex(offset, 4)}</th>
                  {bytes.slice(offset, offset + 16).map((byte, column) => (
                    <td
                      key={column}
                      className={group(offset + column)}
                      data-different={
                        (!!changes &&
                          snapshot.checkpoint_bytes![offset + column] !==
                            snapshot.bytes[offset + column]) ||
                        undefined
                      }
                      title={`Offset ${offset + column} · ${byte} decimal${changes ? ` · checkpoint ${hex(snapshot.checkpoint_bytes![offset + column])} → committed ${hex(snapshot.bytes[offset + column])}` : ""}`}
                    >
                      {hex(byte)}
                    </td>
                  ))}
                  <td className="ascii">
                    {bytes
                      .slice(offset, offset + 16)
                      .map((byte) =>
                        byte >= 32 && byte <= 126
                          ? String.fromCharCode(byte)
                          : "·",
                      )
                      .join("")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="byte-foot">
        <div className="byte-legend">
          <span data-byte="header">Header</span>
          <span data-byte="key">Key</span>
          <span data-byte="value">Value</span>
        </div>
        <div className="byte-paging">
          <button
            aria-label="Previous 256 bytes"
            disabled={start === 0}
            onClick={() => setStart((value) => value - 256)}
          >
            ←
          </button>
          <span className="num">
            {hex(start, 4)}–{hex(start + 255, 4)}
          </span>
          <button
            aria-label="Next 256 bytes"
            disabled={start >= snapshot.page_size - 256}
            onClick={() => setStart((value) => value + 256)}
          >
            →
          </button>
        </div>
      </div>
    </section>
  );
}

function PageStructure({
  snapshot,
  select,
}: {
  snapshot: Snapshot;
  select: (id: number) => void;
}) {
  const page = snapshot.pages.find((item) => item.id === snapshot.page_id);
  if (!page)
    return (
      <section className="inspect-block" aria-label="Tree metadata">
        <h3 className="kicker">Tree metadata · page 0</h3>
        <dl className="inspect-pairs">
          <div>
            <dt>Root page</dt>
            <dd>
              <button
                className="inspect-link"
                onClick={() => select(snapshot.root_page_id)}
              >
                {pageName(snapshot.root_page_id)}
              </button>
            </dd>
          </div>
          <div>
            <dt>Next page ID</dt>
            <dd className="num">{snapshot.page_count + 1}</dd>
          </div>
          <div>
            <dt>Tree height</dt>
            <dd className="num">{snapshot.tree_height}</dd>
          </div>
          <div>
            <dt>Record count</dt>
            <dd className="num">{snapshot.record_count}</dd>
          </div>
          <div>
            <dt>Complete tree CRC32</dt>
            <dd className="num">{snapshot.state_checksum}</dd>
          </div>
        </dl>
        <p className="inspect-note">
          The root, allocation cursor, record count and whole-tree checksum are
          committed with every changed page. A checkpoint of individually valid
          pages from different generations cannot pass this checksum.
        </p>
      </section>
    );
  return (
    <section className="inspect-block" aria-label="Internal page routing">
      <h3 className="kicker">Routing · {page.children.length} children</h3>
      <p className="inspect-note">
        A key equal to a separator takes the right child.
      </p>
      <div className="routing-scroll">
        <table className="routing-table">
          <thead>
            <tr>
              <th scope="col">Lower bound (inclusive)</th>
              <th scope="col">Child</th>
            </tr>
          </thead>
          <tbody>
            {page.children.map((id, index) => (
              <tr key={id}>
                <td>
                  <code
                    title={index === 0 ? undefined : page.separators[index - 1]}
                  >
                    {index === 0
                      ? "below the first separator"
                      : shortKey(page.separators[index - 1], 20)}
                  </code>
                </td>
                <td>
                  <button className="inspect-link" onClick={() => select(id)}>
                    {pageName(id)} <i aria-hidden="true">→</i>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Inspector({
  snapshot,
  selectedKey,
  onSelectKey,
  onTraceKey,
  onSelectPage,
  mode,
  selectedFrame,
  onSelectFrame,
  disabled = false,
}: {
  snapshot: Snapshot;
  selectedKey: string;
  onSelectKey: (key: string) => void;
  onTraceKey?: (key: string) => void;
  onSelectPage: (id: number) => void;
  mode: "live" | "replay";
  selectedFrame?: WalFrame;
  onSelectFrame: (frame: WalFrame) => void;
  disabled?: boolean;
}) {
  const hexRef = useRef<HTMLDetailsElement>(null);
  const [byteFocus, setByteFocus] = useState(0);
  const selected = snapshot.records.find(
    (record) => record.key === selectedKey,
  );
  const page = snapshot.pages.find((item) => item.id === snapshot.page_id);
  const containingFrames = snapshot.wal_frames.filter((frame) =>
    frame.page_ids.includes(snapshot.page_id),
  );
  return (
    <aside className="inspector" aria-labelledby="inspect-title">
      <header className="inspect-head">
        <h2 id="inspect-title" tabIndex={-1}>
          <Icon name="inspect" size={17} />
          Page inspector
        </h2>
        <button
          className="back-to-tree"
          onClick={() => {
            const stage = document.getElementById("tree-stage");
            stage?.scrollIntoView({ block: "start" });
            stage
              ?.querySelector<HTMLElement>(".structure-viewport")
              ?.focus({ preventScroll: true });
          }}
        >
          Tree ↑
        </button>
      </header>

      <label className="inspect-picker">
        <select
          aria-label="PAGE EXPLORER"
          value={snapshot.page_id}
          disabled={disabled}
          onChange={(event) => onSelectPage(Number(event.target.value))}
        >
          <option value="0">P000 · metadata</option>
          {snapshot.pages.map((item) => (
            <option key={item.id} value={item.id}>
              {pageName(item.id)} · {item.kind}
              {item.id === snapshot.root_page_id ? " · root" : ""}
            </option>
          ))}
        </select>
      </label>

      <section
        className="inspect-lineage"
        aria-label="Page and log relationship"
      >
        {containingFrames.length ? (
          <div className="inspect-log-links">
            <span className="kicker">In the log</span>
            {containingFrames.map((frame) => (
              <button
                key={frame.generation}
                disabled={disabled}
                aria-pressed={selectedFrame?.generation === frame.generation}
                title={`Log generation ${frame.generation} contains an image of this page. The inspector shows its current ${mode === "replay" ? "captured" : "committed"} bytes.`}
                onClick={() => onSelectFrame(frame)}
              >
                WAL gen {frame.generation}
              </button>
            ))}
          </div>
        ) : (
          <p
            title={`Page generation ${snapshot.page_generation}; main-file generation ${snapshot.checkpoint_generation ?? "unavailable"}.`}
          >
            {snapshot.wal_frame_count > snapshot.wal_frames.length
              ? "No image in the last 32 log entries"
              : "Not in the retained log"}
          </p>
        )}
      </section>

      <PageLayout
        snapshot={snapshot}
        selected={selected}
        onSelect={onSelectKey}
      />

      <dl className="inspect-facts">
        <div>
          <dt>Gen</dt>
          <dd className="num">{snapshot.page_generation}</dd>
        </div>
        <div>
          <dt>CRC32</dt>
          <dd className="num">{snapshot.checksum}</dd>
        </div>
      </dl>

      {selected && (
        <div className="inspect-record-link" aria-label="Selected record bytes">
          <span className="num">
            {pageName(snapshot.page_id)} → bytes {selected.offset}–
            {selected.offset + selected.length - 1}
          </span>
          <button
            onClick={() => {
              if (!hexRef.current) return;
              setByteFocus((value) => value + 1);
              hexRef.current.open = true;
              hexRef.current.scrollIntoView({ block: "nearest" });
            }}
          >
            Show selected bytes ↓
          </button>
          {onTraceKey && (
            <button
              title="Look up this full key in the live engine and follow its route"
              disabled={disabled}
              onClick={() => onTraceKey(selected.key)}
            >
              Trace GET <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      )}

      {snapshot.page_kind === "leaf" ? (
        <section className="inspect-block" aria-label="Page records">
          <h3 className="kicker">
            Records <em className="num">{snapshot.records.length}</em>
          </h3>
          {snapshot.records.length ? (
            <div className="inspect-records">
              {snapshot.records.map((record) => (
                <button
                  key={record.key}
                  className="inspect-record"
                  aria-pressed={record.key === selectedKey}
                  onClick={() => onSelectKey(record.key)}
                >
                  <strong title={record.key}>
                    {/^item\/\d{5}\/k{53}$/.test(record.key) ? (
                      <>
                        {record.key.slice(0, 11)}
                        <span>{record.key.slice(11)}</span>
                      </>
                    ) : record.key.startsWith("sample/") ? (
                      shortKey(record.key)
                    ) : (
                      record.key
                    )}
                  </strong>
                  <span title={record.value}>
                    {record.value
                      ? shortKey(record.value, 30)
                      : "(empty string)"}
                  </span>
                  <small className="num">
                    {record.length.toLocaleString()} B
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p className="inspect-note">
              This leaf is empty. Commit a key and its bytes appear here.
            </p>
          )}
          {selected && (
            <details className="inspect-value">
              <summary>
                Full value · {selected.value_length.toLocaleString()} bytes
              </summary>
              <pre>{selected.key}</pre>
              <pre>{selected.value || "(empty string)"}</pre>
            </details>
          )}
          {page?.next_leaf != null && (
            <button
              className="inspect-next"
              onClick={() => onSelectPage(page.next_leaf!)}
            >
              Next leaf <b className="num">{pageName(page.next_leaf)} →</b>
            </button>
          )}
        </section>
      ) : (
        <PageStructure snapshot={snapshot} select={onSelectPage} />
      )}

      <details className="inspect-hex" ref={hexRef}>
        <summary>
          Raw bytes <span className="num">hex</span>
        </summary>
        <ByteView
          snapshot={snapshot}
          selected={selected}
          focusToken={byteFocus}
        />
      </details>
    </aside>
  );
}
