import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { Icon } from "./Icon";
import { shortKey, pageName, indexRecords } from "./pages";
import type { CapturedPage, Snapshot, TreePage, WalFrame } from "./types";
import "./structure.css";

interface StructureProps {
  snapshot: Snapshot;
  selectedPageId: number;
  onSelect: (id: number, key?: string) => void;
  capturedPages?: CapturedPage[];
  previousPages?: CapturedPage[];
  disabled?: boolean;
  mode: "live" | "replay";
  linkedFrame?: WalFrame;
  selectedKey?: string;
  clearLog: () => void;
  operationKey: string;
  pulseAllowed?: boolean;
}

interface Placed {
  page: TreePage;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Row {
  level: number;
  pages: TreePage[];
  before: number;
  after: number;
  beforeId: number | null;
  afterId: number | null;
}

const CARD_GAP = 24;
const PAD = 20;
const plural = (count: number, noun: string) =>
  `${noun}${count === 1 ? "" : "s"}`;

function routeLabel(snapshot: Snapshot) {
  const event = [...snapshot.events]
    .reverse()
    .find((item) =>
      [
        "read_found",
        "read_missing",
        "range_read",
        "transaction_committed",
      ].includes(item.kind),
    );
  if (event?.kind === "range_read") return "Range scan";
  if (event?.kind === "transaction_committed") return "Write route";
  if (event?.kind === "read_found") return "Lookup · found";
  if (event?.kind === "read_missing") return "Lookup · missing";
  return "Search";
}

/**
 * The tree, drawn from real page relationships.
 *
 * Every allocated page appears in the page map. The stage below it draws a
 * contiguous, correctly ordered slice of each level around the selected page,
 * so edges are always real parent/child links and never invented shortcuts.
 */
export function Structure({
  snapshot,
  selectedPageId,
  onSelect,
  capturedPages,
  previousPages,
  disabled = false,
  mode,
  linkedFrame,
  selectedKey,
  clearLog,
  operationKey,
  pulseAllowed = true,
}: StructureProps) {
  const titleId = useId();
  const legendId = useId();
  const arrowId = useId().replaceAll(":", "");
  const viewportRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(880);
  const [zoom, setZoom] = useState(1);
  const lastOperation = useRef(operationKey);
  const [recentOperation, setRecentOperation] = useState("");
  useEffect(() => {
    if (lastOperation.current === operationKey) return;
    lastOperation.current = operationKey;
    setRecentOperation(operationKey);
    const timer = setTimeout(() => setRecentOperation(""), 2000);
    return () => clearTimeout(timer);
  }, [operationKey]);
  const [anchor, setAnchor] = useState<{ key: string; id: number } | null>(
    null,
  );

  const model = useMemo(() => {
    const pages = new Map(snapshot.pages.map((page) => [page.id, page]));
    const parents = new Map<number, number>();
    const levels = new Map<number, TreePage[]>();
    const root = pages.get(snapshot.root_page_id);
    const seen = new Set<number>();
    // Depth-first from the root so each level is ordered by key, not by id.
    const walk = (page: TreePage) => {
      if (seen.has(page.id)) return;
      seen.add(page.id);
      const row = levels.get(page.level) ?? [];
      row.push(page);
      levels.set(page.level, row);
      for (const id of page.children) {
        const child = pages.get(id);
        if (!child) continue;
        parents.set(id, page.id);
        walk(child);
      }
    };
    if (root) walk(root);
    // Any page unreachable from the root still belongs in the map.
    for (const page of snapshot.pages)
      if (!seen.has(page.id)) {
        const row = levels.get(page.level) ?? [];
        row.push(page);
        levels.set(page.level, row);
      }
    return { pages, parents, levels };
  }, [
    snapshot.session_id,
    snapshot.database_id,
    snapshot.generation,
    snapshot.page_count,
    snapshot.root_page_id,
  ]);

  const { pages, parents, levels } = model;
  const selected = pages.get(selectedPageId);
  const anchorKey = `${snapshot.database_id}:${snapshot.generation}`;
  const held = anchor?.key === anchorKey ? pages.get(anchor.id) : undefined;
  // Metadata (P0) is not a tree node; keep the last tree selection on stage.
  const focus = selected ?? held ?? pages.get(snapshot.root_page_id);

  useEffect(() => {
    if (selected) setAnchor({ key: anchorKey, id: selected.id });
  }, [selected?.id, anchorKey]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(260, Math.floor(entry.contentRect.width))),
    );
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const spine = useMemo(() => {
    const chain = new Map<number, number>();
    let current = focus;
    while (current) {
      chain.set(current.level, current.id);
      const parent = parents.get(current.id);
      current = parent === undefined ? undefined : pages.get(parent);
    }
    return chain;
  }, [focus?.id, parents, pages]);

  const available = Math.max(260, width);
  const small = available < 500;
  const single = snapshot.tree_height === 1;
  const dense = snapshot.tree_height > 2 || snapshot.page_count > 3;
  const ROW_GAP = dense ? 38 : small ? 48 : 62;
  const perRow = Math.max(2, Math.min(9, Math.floor((available - 80) / 178)));
  const prior = useMemo(() => indexRecords(previousPages), [previousPages]);
  const captured = useMemo(
    () => new Map(capturedPages?.map((p) => [p.page_id, p.records])),
    [capturedPages],
  );
  const rows: Row[] = [];
  for (let level = snapshot.tree_height - 1; level >= 0; level--) {
    const all = levels.get(level) ?? [];
    let candidates = all;
    const above = rows.at(-1);
    if (above) {
      const drawn = new Set(above.pages.map((page) => page.id));
      const linked = all.filter((page) =>
        drawn.has(parents.get(page.id) ?? -1),
      );
      if (linked.length) candidates = linked;
    }
    let start = 0;
    if (candidates.length > perRow) {
      const target = candidates.findIndex(
        (page) => page.id === spine.get(level),
      );
      start = Math.max(
        0,
        Math.min(
          candidates.length - perRow,
          (target < 0 ? 0 : target) - Math.floor((perRow - 1) / 2),
        ),
      );
    }
    const slice = candidates.slice(start, start + perRow);
    rows.push({
      level,
      pages: slice,
      before: start,
      after: Math.max(0, candidates.length - start - slice.length),
      beforeId: start > 0 ? candidates[start - 1].id : null,
      afterId:
        candidates.length > start + slice.length
          ? candidates[start + slice.length].id
          : null,
    });
  }

  const widest = Math.max(1, ...rows.map((row) => row.pages.length));
  // Elision chips sit outside the card band, so reserve their gutters first.
  const gutter = rows.some((row) => row.before > 0 || row.after > 0)
    ? 52
    : small
      ? 10
      : 30;
  const room = available - gutter * 2 - CARD_GAP * (widest - 1);
  const cardW = Math.max(
    130,
    Math.min(
      single ? 462 : widest === 2 ? 300 : 236,
      Math.floor(room / widest),
    ),
  );
  const sceneW = Math.max(
    available,
    widest * cardW + CARD_GAP * (widest - 1) + 2 * gutter,
  );
  const placed: Placed[] = [];
  const rowY: number[] = [];
  let top = PAD;
  rows.forEach((row, index) => {
    rowY.push(top);
    const h = single
      ? 216
      : dense
        ? 112
        : row.level > 0
          ? 112
          : small
            ? 144
            : 158;
    const w =
      widest === 2 && index === 0 ? Math.min(300, sceneW - 2 * gutter) : cardW;
    const span = row.pages.length * w + CARD_GAP * (row.pages.length - 1);
    const left = (sceneW - span) / 2;
    row.pages.forEach((page, column) =>
      placed.push({ page, x: left + column * (w + CARD_GAP), y: top, w, h }),
    );
    top += h + ROW_GAP;
  });
  const sceneH =
    top - ROW_GAP + PAD + (single ? (snapshot.staged.length ? 80 : 50) : 0);
  const coordinates = new Map(placed.map((item) => [item.page.id, item]));

  const path = snapshot.last_search_path;
  const onPath = new Set(path);
  const changed = new Set(snapshot.changed_pages);
  const linked = new Set(linkedFrame?.page_ids);
  const operation = snapshot.events.at(-1)?.operation;
  const kinds = new Set(
    snapshot.events
      .filter((event) => event.operation === operation)
      .map((event) => event.kind),
  );
  const affected = kinds.has("transaction_committed")
    ? changed
    : kinds.has("checkpoint_complete")
      ? new Set(snapshot.events.at(-1)?.written_page_ids ?? [])
      : kinds.has("read_found") ||
          kinds.has("read_missing") ||
          kinds.has("range_read")
        ? onPath
        : new Set<number>();
  const split = new Set(
    snapshot.splits.flatMap((item) => [item.left, item.right]),
  );
  // A commit that rewrites most of the tree is true but not followable. Keep
  // the loud treatment for changes small enough to trace, and let a bulk
  // insert read as a quiet edge instead of colouring every card at once.
  const loudChange = changed.size > 0 && changed.size <= 6;
  const onPathEdge = (from: number, to: number) =>
    path.some((id, index) => id === from && path[index + 1] === to);

  const edges = placed.flatMap((item) => {
    const parent = coordinates.get(parents.get(item.page.id) ?? -1);
    return parent ? [{ from: parent, to: item }] : [];
  });
  const leafRow = rows.at(-1);
  const leafLinks = (leafRow?.pages ?? []).flatMap((page, index) => {
    const next = leafRow!.pages[index + 1];
    if (!next || page.next_leaf !== next.id) return [];
    const from = coordinates.get(page.id);
    const to = coordinates.get(next.id);
    return from && to ? [{ from, to }] : [];
  });

  // Identity-stable so the memoized page-map cells can skip re-rendering.
  const latest = useRef({ anchorKey, onSelect });
  latest.current = { anchorKey, onSelect };
  const select = useCallback((id: number) => {
    setAnchor({ key: latest.current.anchorKey, id });
    latest.current.onSelect(id);
  }, []);

  const fit = () => {
    setZoom(Math.min(1, available / sceneW));
    viewportRef.current?.scrollTo({ left: 0, top: 0 });
  };

  const lineage: TreePage[] = [];
  if (focus) {
    let ancestor = parents.get(focus.id);
    while (ancestor !== undefined && lineage.length < snapshot.tree_height) {
      const page = pages.get(ancestor);
      if (!page) break;
      lineage.unshift(page);
      ancestor = parents.get(page.id);
    }
  }

  const trail: (number | null)[] =
    path.length > 7 ? [...path.slice(0, 3), null, ...path.slice(-3)] : path;

  function card({ page, x, y, w, h }: Placed) {
    const isRoot = page.id === snapshot.root_page_id;
    const route = onPath.has(page.id);
    const didSplit =
      pulseAllowed && kinds.has("transaction_committed") && split.has(page.id);
    const didChange =
      pulseAllowed &&
      kinds.has("transaction_committed") &&
      changed.has(page.id);
    const isSelected = selectedPageId === page.id;
    const fill = page.used_bytes / snapshot.page_size;
    const role = isRoot
      ? single
        ? "Root · leaf"
        : "Root"
      : page.kind === "internal"
        ? "Branch"
        : "Leaf";
    const records =
      captured.get(page.id) ??
      (page.id === snapshot.page_id ? snapshot.records : undefined);
    // On a compact leaf the selected key takes priority over the first key.
    const match =
      isSelected && selectedKey && records?.some((r) => r.key === selectedKey)
        ? selectedKey
        : null;
    const summaryKey = match ?? page.first_key;
    const limit = w < 185 ? 14 : Math.floor((w - 42) / 8);
    const showRows =
      page.kind === "leaf" &&
      records !== undefined &&
      records.length > 0 &&
      records.length <= (single ? 4 : 3) &&
      !dense;
    const tag = didSplit ? "Split" : didChange ? "Write" : null;
    const unit = page.kind === "leaf" ? "record" : "separator";
    const description = [
      `${role} page ${page.id}, level ${page.level}`,
      `${page.count} ${plural(page.count, unit)}`,
      `${page.used_bytes.toLocaleString()} of ${snapshot.page_size.toLocaleString()} bytes, ${Math.round(fill * 100)} percent full`,
      ...(page.first_key === null
        ? []
        : [
            `${page.kind === "leaf" ? "First key" : "First separator"}: ${page.first_key}`,
          ]),
      ...(page.kind === "leaf" && page.last_key !== null
        ? [`Last key: ${page.last_key}`]
        : []),
      ...(route ? ["On the latest search path"] : []),
      ...(linked.has(page.id)
        ? [`Included in selected WAL generation ${linkedFrame?.generation}`]
        : []),
      ...(didSplit
        ? ["Split in the latest commit"]
        : didChange
          ? ["Changed in the latest commit"]
          : []),
    ].join(". ");
    return (
      <div
        key={page.id}
        className="canvas-page"
        data-size={single ? "single" : dense ? "dense" : "normal"}
        data-narrow={w < 205 || undefined}
        style={
          {
            left: x,
            top: y,
            width: w,
            height: h,
            "--node-height": h + "px",
          } as CSSProperties
        }
        data-page-id={page.id}
        data-page-kind={page.kind}
        data-root={isRoot || undefined}
        data-selected={isSelected || undefined}
        data-route={route || undefined}
        data-write={didSplit ? "split" : didChange ? "changed" : undefined}
        data-quiet={!loudChange || undefined}
        data-log={linked.has(page.id) ? linkedFrame?.generation : undefined}
        data-recent={
          (pulseAllowed &&
            recentOperation === operationKey &&
            affected.has(page.id)) ||
          undefined
        }
        data-operation-tone={
          kinds.has("checkpoint_complete")
            ? "checkpointed"
            : kinds.has("transaction_committed")
              ? "committed"
              : "selected"
        }
      >
        <button
          className="page-hit"
          type="button"
          onClick={() => select(page.id)}
          disabled={disabled}
          aria-label={`Inspect ${page.kind} page ${page.id}${isRoot ? ", root" : ""}`}
          aria-pressed={isSelected}
          aria-description={description}
          title={description}
        />
        <div className="canvas-page-top">
          <Icon
            name={page.kind === "leaf" ? "page" : "tree"}
            size={single ? 20 : 16}
          />
          <b className="num">{pageName(page.id)}</b>
          <span>{role}</span>
          {loudChange && tag && <small>{tag}</small>}
        </div>
        <div className="canvas-page-body">
          {showRows ? (
            records.map((record) => {
              const before = prior.get(record.key);
              const change =
                previousPages && !before
                  ? "New"
                  : before && before.page !== page.id
                    ? `← ${pageName(before.page)}`
                    : null;
              return (
                <button
                  className="node-key num"
                  type="button"
                  key={record.key}
                  title={record.key}
                  disabled={disabled}
                  aria-label={`Inspect record ${record.key} on ${pageName(page.id)}`}
                  aria-pressed={isSelected && selectedKey === record.key}
                  onClick={() => {
                    onSelect(page.id, record.key);
                    if (window.matchMedia("(max-width:1119px)").matches)
                      document.getElementById("inspect-title")?.focus();
                  }}
                >
                  <span>{shortKey(record.key, limit)}</span>
                  {change && w > 180 ? (
                    <em>{change}</em>
                  ) : w > 265 ? (
                    <small>{record.length.toLocaleString()} B</small>
                  ) : null}
                </button>
              );
            })
          ) : page.count === 0 ? (
            <div className="node-empty">
              <Icon name="page" size={25} />
              Empty leaf
            </div>
          ) : (
            <div className="node-summary">
              <strong className="num">
                {page.count} {plural(page.count, unit)}
              </strong>
              {summaryKey !== null && (
                <span
                  className="num"
                  data-match={!!match || undefined}
                  title={summaryKey}
                >
                  {shortKey(summaryKey, limit)}
                </span>
              )}
              {single && !match && page.count > 1 && page.last_key !== null && (
                <span className="num" title={page.last_key}>
                  … {shortKey(page.last_key, limit)}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="canvas-page-fill">
          <span className="canvas-page-bar" aria-hidden="true">
            <i style={{ width: `${fill * 100}%` }} />
            {showRows &&
              records.slice(1).map((r) => (
                <b
                  key={r.offset}
                  style={{
                    left: `${(r.offset / snapshot.page_size) * 100}%`,
                  }}
                />
              ))}
          </span>
          <span className="canvas-page-bytes num">
            {showRows && w > 206 && (
              <span>
                {page.count} {plural(page.count, "record")}
              </span>
            )}
            <span>{page.used_bytes.toLocaleString()} B</span>
            <span>{Math.round(fill * 100)}%</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <section className="structure" aria-labelledby={titleId} data-mode={mode}>
      <header className="structure-head">
        <h2 className="structure-title" id={titleId}>
          <Icon name="tree" size={17} /> B+ tree
        </h2>
        <nav
          className="structure-crumbs"
          aria-label="Tree ancestry"
          data-depth={lineage.length + 1}
        >
          {[...lineage, ...(focus ? [focus] : [])].map((page, index) => (
            <span key={page.id}>
              {index > 0 && <i aria-hidden="true">/</i>}
              <button
                type="button"
                disabled={disabled}
                onClick={() => select(page.id)}
                aria-current={page.id === focus?.id ? "location" : undefined}
              >
                {page.id === snapshot.root_page_id ? "Root " : ""}
                {pageName(page.id)}
              </button>
            </span>
          ))}
        </nav>
        <button
          className="jump-inspect"
          onClick={() => document.getElementById("inspect-title")?.focus()}
        >
          Inspect <Icon name="down" size={13} />
        </button>
        <div className="structure-zoom" aria-label="Tree view controls">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))}
          >
            <Icon name="minus" size={16} />
          </button>
          <output aria-label="Tree zoom" className="num">
            {Math.round(zoom * 100)}%
          </output>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= 1.75}
            onClick={() => setZoom((value) => Math.min(1.75, value + 0.25))}
          >
            <Icon name="plus" size={16} />
          </button>
          <button type="button" className="structure-fit" onClick={fit}>
            <Icon name="fit" size={14} /> Fit
          </button>
        </div>
      </header>

      {(linkedFrame || selectedKey) && (
        <div className="structure-selection" aria-label="Linked selection">
          {linkedFrame ? (
            <>
              <strong>WAL gen {linkedFrame.generation}</strong>
              <span>
                {linkedFrame.page_ids.filter((id) => id !== 0).length} tree
                pages linked
                {linkedFrame.page_ids.includes(0)
                  ? " · metadata P000 in log"
                  : ""}
              </span>
              <button onClick={clearLog}>Clear log selection</button>
            </>
          ) : (
            <>
              <strong>{pageName(selectedPageId)}</strong>
              <span title={selectedKey}>
                Record {shortKey(selectedKey ?? "", 36)}
              </span>
            </>
          )}
        </div>
      )}

      <PageMap
        snapshot={snapshot}
        levels={levels}
        selectedPageId={selectedPageId}
        onSelect={select}
        disabled={disabled}
        linked={linked}
        quietChange={!loudChange}
        writes={
          pulseAllowed && kinds.has("transaction_committed")
            ? affected
            : undefined
        }
        checkpoint={kinds.has("checkpoint_complete") ? affected : undefined}
      />

      <div
        className="structure-viewport"
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label="Interactive B+ tree canvas"
        aria-describedby={legendId}
      >
        <div
          className="structure-space"
          style={{ width: sceneW * zoom, height: sceneH * zoom }}
        >
          <div
            className="structure-scene"
            style={{
              width: sceneW,
              height: sceneH,
              transform: `scale(${zoom})`,
            }}
          >
            <svg
              className="structure-edges"
              viewBox={`0 0 ${sceneW} ${sceneH}`}
              width={sceneW}
              height={sceneH}
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={`leaf-arrow-${arrowId}`}
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M1 1.4 L5.6 3.5 L1 5.6" />
                </marker>
              </defs>
              {edges.map(({ from, to }) => {
                const x1 = from.x + from.w / 2;
                const y1 = from.y + from.h;
                const x2 = to.x + to.w / 2;
                const y2 = to.y;
                return (
                  <path
                    key={`${from.page.id}:${to.page.id}`}
                    className="structure-edge"
                    data-route={
                      onPathEdge(from.page.id, to.page.id) || undefined
                    }
                    d={`M${x1},${y1} C${x1},${y1 + ROW_GAP * 0.55} ${x2},${y2 - ROW_GAP * 0.55} ${x2},${y2}`}
                  />
                );
              })}
              {leafLinks.map(({ from, to }) => (
                <path
                  key={`leaf:${from.page.id}`}
                  className="structure-leaf-link"
                  markerEnd={`url(#leaf-arrow-${arrowId})`}
                  data-route={onPathEdge(from.page.id, to.page.id) || undefined}
                  d={`M${from.x + from.w + 3},${from.y + from.h / 2} H${to.x - 5}`}
                />
              ))}
            </svg>
            {placed.map(card)}
            {rows.map((row, index) => {
              const y = rowY[index] + 42;
              return (
                <span key={`marks:${row.level}`}>
                  {row.before > 0 && row.beforeId !== null && (
                    <button
                      type="button"
                      className="structure-more"
                      style={{ left: 2, top: y } as CSSProperties}
                      disabled={disabled}
                      onClick={() => select(row.beforeId!)}
                      aria-label={`${row.before} earlier level ${row.level} ${plural(row.before, "page")}; open ${pageName(row.beforeId!)}`}
                      title={`${row.before} earlier pages on this level`}
                    >
                      <i aria-hidden="true">←</i>
                      <b className="num">{row.before}</b>
                    </button>
                  )}
                  {row.after > 0 && row.afterId !== null && (
                    <button
                      type="button"
                      className="structure-more"
                      style={{ left: sceneW - 48, top: y } as CSSProperties}
                      disabled={disabled}
                      onClick={() => select(row.afterId!)}
                      aria-label={`${row.after} later level ${row.level} ${plural(row.after, "page")}; open ${pageName(row.afterId!)}`}
                      title={`${row.after} later pages on this level`}
                    >
                      <b className="num">{row.after}</b>
                      <i aria-hidden="true">→</i>
                    </button>
                  )}
                </span>
              );
            })}
            {single &&
              (snapshot.staged.length ? (
                <div
                  className="structure-note node-pending"
                  style={{ top: rowY[0] + 232 }}
                >
                  <b>
                    <Icon name="memory" size={16} />
                    Staged in memory · {
                      snapshot.staged_page_count
                    } candidate{" "}
                    {plural(snapshot.staged_page_count ?? 0, "page")}
                  </b>
                  <span>
                    {snapshot.staged
                      .slice(0, 2)
                      .map((item) => shortKey(item.key, 14))
                      .join("  +  ")}
                    {snapshot.staged.length > 2
                      ? ` +${snapshot.staged.length - 2} more`
                      : ""}
                  </span>
                </div>
              ) : (
                <p className="structure-note" style={{ top: rowY[0] + 234 }}>
                  {snapshot.record_count === 0
                    ? "Commit a key to place its first record here."
                    : snapshot.record_count <= 4 && snapshot.page_id !== 0
                      ? "Select a key to inspect its bytes."
                      : "Select a page to see its records."}
                </p>
              ))}
          </div>
        </div>
      </div>

      <div className="structure-route" hidden={path.length === 0 || single}>
        <Icon name="route" size={16} />
        <span className="kicker">{routeLabel(snapshot)}</span>
        <div data-testid="search-path" title={path.map(pageName).join(" → ")}>
          {path.length ? (
            trail.map((id, index) => (
              <span key={`${index}:${id}`}>
                {id === null ? (
                  <small title={`${path.length - 6} intermediate pages`}>
                    ⋯
                  </small>
                ) : (
                  <>
                    {index > 0 && trail[index - 1] !== null && (
                      <i aria-hidden="true">→</i>
                    )}
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => select(id)}
                    >
                      {pageName(id)}
                    </button>
                  </>
                )}
              </span>
            ))
          ) : (
            <small>A lookup or scan reveals its route.</small>
          )}
        </div>
        {path.length > 7 && (
          <small className="structure-route-kind">{path.length} pages</small>
        )}
      </div>

      <p id={legendId} className="sr-only">
        Each node is one real {snapshot.page_size / 1024} KB page. A cyan border
        marks the latest search path, a green edge marks a page changed by the
        last commit, and a filled cyan edge marks the page being inspected.
      </p>
    </section>
  );
}

/**
 * Every allocated page at once. Bars are ordered by level and key, and their
 * fill is the page's real byte occupancy, so growth and splits are visible
 * even when the stage can only draw a slice.
 */
function PageMap({
  snapshot,
  levels,
  selectedPageId,
  onSelect,
  disabled,
  linked,
  quietChange,
  writes,
  checkpoint,
}: {
  snapshot: Snapshot;
  levels: Map<number, TreePage[]>;
  selectedPageId: number;
  onSelect: (id: number) => void;
  disabled: boolean;
  linked: Set<number>;
  quietChange: boolean;
  writes?: Set<number>;
  checkpoint?: Set<number>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Selecting a live page disables the map while the engine answers, which
  // drops focus. Restore it once the new selection arrives and re-enables.
  const following = useRef(false);
  const route = useMemo(
    () => new Set(snapshot.last_search_path),
    [snapshot.session_id, snapshot.last_search_path],
  );
  const { ordered, flat } = useMemo(() => {
    const ordered = [...levels.keys()].sort((a, b) => b - a);
    return {
      ordered,
      flat: ordered.flatMap((level) => levels.get(level) ?? []),
    };
  }, [levels]);

  useEffect(() => {
    if (!following.current || disabled) return;
    following.current = false;
    containerRef.current
      ?.querySelector<HTMLButtonElement>(`[data-map-page="${selectedPageId}"]`)
      ?.focus();
  }, [selectedPageId, disabled]);

  const step: Record<string, number> = {
    ArrowLeft: -1,
    ArrowUp: -1,
    ArrowRight: 1,
    ArrowDown: 1,
  };

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const shift = step[event.key];
    if (shift === undefined && event.key !== "Home" && event.key !== "End")
      return;
    event.preventDefault();
    const index = flat.findIndex((page) => page.id === selectedPageId);
    const at = index < 0 ? 0 : index;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? flat.length - 1
          : Math.max(0, Math.min(flat.length - 1, at + shift));
    const target = flat[next];
    if (!target || target.id === selectedPageId) return;
    following.current = true;
    onSelect(target.id);
  }

  if (snapshot.page_count <= 3) return null;
  return (
    <div
      className="page-map-strip"
      ref={containerRef}
      role="group"
      aria-label="Page map"
      title="Every allocated page, by level. Arrow keys walk them all."
      onKeyDown={move}
    >
      <span className="kicker">
        <em className="num">{snapshot.page_count}</em>
        pages
      </span>
      <div className="page-map-levels">
        {ordered.map((level) => {
          const row = levels.get(level) ?? [];
          return (
            <div key={level} className="page-map-row" data-level={level}>
              <span className="page-map-tag num" aria-hidden="true">
                L{level}
              </span>
              <div
                className="page-map-cells"
                data-quiet={quietChange || undefined}
              >
                {row.map((page) => (
                  <MapCell
                    key={page.id}
                    id={page.id}
                    kind={page.kind}
                    bytes={page.used_bytes}
                    pageSize={snapshot.page_size}
                    selected={page.id === selectedPageId}
                    changed={!!writes?.has(page.id)}
                    checkpointed={!!checkpoint?.has(page.id)}
                    tabbable={
                      page.id === (selectedPageId || snapshot.root_page_id)
                    }
                    route={route.has(page.id)}
                    linked={linked.has(page.id)}
                    disabled={disabled}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * One bar in the page map. A large tree draws hundreds of these, and only a
 * few change between operations, so the cell takes primitive props and skips
 * its own re-render when none of them moved.
 */
const MapCell = memo(function MapCell({
  id,
  kind,
  bytes,
  pageSize,
  selected,
  changed,
  checkpointed,
  tabbable,
  route,
  linked,
  disabled,
  onSelect,
}: {
  id: number;
  kind: TreePage["kind"];
  bytes: number;
  pageSize: number;
  selected: boolean;
  changed: boolean;
  checkpointed: boolean;
  tabbable: boolean;
  route: boolean;
  linked: boolean;
  disabled: boolean;
  onSelect: (id: number) => void;
}) {
  return (
    <button
      type="button"
      data-map-page={id}
      className="page-map-cell"
      tabIndex={tabbable ? 0 : -1}
      disabled={disabled}
      data-selected={selected || undefined}
      data-write={changed || undefined}
      data-checkpoint={checkpointed || undefined}
      data-route={route || undefined}
      data-log={linked || undefined}
      onClick={() => onSelect(id)}
      aria-label={`Inspect ${kind} page ${id}, ${Math.round((bytes / pageSize) * 100)} percent full${checkpointed ? ", written at checkpoint" : ""}`}
      title={`${pageName(id)} · ${bytes.toLocaleString()} B${checkpointed ? " · Written at checkpoint" : ""}`}
    >
      <i style={{ height: `${Math.max(8, (bytes / pageSize) * 100)}%` }} />
    </button>
  );
});
