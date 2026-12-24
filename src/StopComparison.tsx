import type { LabResult } from "./types";
import { boundaries } from "./boundaries";
import { pageName } from "./pages";

function explain(a: LabResult, b: LabResult) {
  if (a.outcome !== b.outcome) {
    if (a.outcome === "batch_recovered")
      return "Only the earlier stop kept both keys. Inspect both receipts before drawing a conclusion.";
    return a.boundary === "after_commit_marker"
      ? "Only the later stop kept both keys. At the earlier stop the marker had been written but the log had not synced."
      : "Only the later stop kept both keys. The earlier log lacked a complete commit marker, so reopening kept the original tree.";
  }
  if (a.outcome === "batch_absent") {
    return "Neither trial recovered a committed batch. Recovery kept the original tree in both trials.";
  }
  if (a.commit_returned !== b.commit_returned) {
    return "Both writes survived in each trial. At the earlier stop the worker never returned a reply. A missing reply alone cannot tell the caller whether the write survived.";
  }
  if (
    a.snapshot.recovery.replayed_transactions !==
    b.snapshot.recovery.replayed_transactions
  ) {
    return "Both trees contain the split. The earlier trial needed the log to recover it. By the later stop the main file already held the complete tree.";
  }
  if (a.snapshot.recovery.repaired_page || b.snapshot.recovery.repaired_page) {
    return "A partial checkpoint left the main file inconsistent. The log supplied the page images needed to reconstruct the split.";
  }
  if (!a.commit_returned)
    return "Both workers stopped before replying. Recovery found a complete transaction each time.";
  return a.snapshot.recovery.replayed_transactions
    ? "Both replies came back before the crash. Each reopen replayed the logged split."
    : "The complete split was already in both main files. Neither reopen needed to replay a transaction.";
}

// Lay out the verified child links in key order. Each leaf owns one slot.
function RecoveredTree({ receipt }: { receipt: LabResult }) {
  const { pages, tree_height, root_page_id } = receipt.snapshot;
  const leaves = pages.filter((p) => p.kind === "leaf").length;
  const nodes: { id: number; x: number; y: number; fresh: boolean }[] = [];
  const links: string[] = [];
  let slot = 0;
  function visit(id: number): number {
    const page = pages[id - 1];
    const children = page.children.map(visit);
    const x = children.length
      ? (children[0] + children[children.length - 1]) / 2
      : 9 + (252 * (++slot - 0.5)) / leaves;
    const y = 10 + (tree_height - 1 - page.level) * 30;
    for (const child of children) links.push(`M${x} ${y}v15H${child}v15`);
    nodes.push({
      id,
      x,
      y,
      fresh: page.generation > receipt.baseline.generation,
    });
    return x;
  }
  visit(root_page_id);
  return (
    <svg
      viewBox="0 0 270 81"
      role="img"
      aria-label={`Recovered tree, ${tree_height} levels, ${leaves} leaves, ${nodes.filter((n) => n.fresh).length} pages newer than the baseline`}
    >
      <path
        d={links.join(" ")}
        stroke="var(--ink-ghost)"
        strokeWidth="1"
        fill="none"
      />
      {nodes.map((n) => (
        <rect
          key={n.id}
          x={n.x - (n.id === root_page_id ? 10 : leaves > 20 ? 1.6 : 7)}
          y={n.y - 4}
          width={n.id === root_page_id ? 20 : leaves > 20 ? 3.2 : 14}
          height="8"
          rx="1.4"
          fill={n.fresh ? "var(--committed)" : "var(--checkpointed)"}
        >
          <title>
            {pageName(n.id)} · generation {pages[n.id - 1].generation}
          </title>
        </rect>
      ))}
    </svg>
  );
}

export function StopComparison({
  pair,
  selected,
  onSelect,
}: {
  pair: [LabResult, LabResult];
  selected: LabResult;
  onSelect: (id: string) => void;
}) {
  const [a, b] = pair;
  const rows: [string, (r: LabResult) => string | number][] = [
    ["Commit reply", (r) => (r.commit_returned ? "Yes" : "No")],
    [
      "Keys found",
      (r) => `${r.attempted.filter((item) => item.found).length} of 2`,
    ],
    ["Records", (r) => r.verified_records],
    ["Root", (r) => pageName(r.snapshot.root_page_id)],
    ["Levels", (r) => r.snapshot.tree_height],
    ["Pages", (r) => r.snapshot.page_count],
    ["Log replays", (r) => r.snapshot.recovery.replayed_transactions],
    [
      "Tail discarded",
      (r) => r.snapshot.recovery.discarded_tail_bytes.toLocaleString() + " B",
    ],
  ];
  return (
    <section className="stop-pair" aria-label="Recovered trees">
      <header>
        <h3>
          {a.scenario === "root_split" ? "Root split" : "First split"} · two
          stops
        </h3>
        <p role="status">{explain(a, b)}</p>
        {pair.some((r) => r.boundary === "after_commit_marker") && (
          <p>
            The marker had not synced at stop{" "}
            {a.boundary === "after_commit_marker" ? "A" : "B"}. Survival here
            does not establish power-loss durability.
          </p>
        )}
      </header>
      <div className="pair-trees">
        {pair.map((r, i) => {
          const point = boundaries.find((p) => p.boundary === r.boundary)!;
          return (
            <button
              key={r.run_id}
              aria-pressed={r === selected}
              onClick={() => onSelect(r.run_id)}
            >
              <span>
                <b>{i ? "B" : "A"}</b> {point.name}
              </span>
              <RecoveredTree receipt={r} />
              <strong>
                {r.outcome === "batch_recovered" ? "Both keys" : "Neither key"}
              </strong>
            </button>
          );
        })}
      </div>
      <p className="tree-key">
        <span>Baseline pages</span>
        <span>Newer pages</span>
      </p>
      <table>
        <caption className="sr-only">
          Recovery results for stops A and B
        </caption>
        <thead>
          <tr>
            <th scope="col">After reopen</th>
            <th scope="col">A</th>
            <th scope="col">B</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, get]) => (
            <tr key={name} data-changed={get(a) !== get(b)}>
              <th scope="row">{name}</th>
              <td>{get(a)}</td>
              <td>{get(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Select a tree to inspect its receipt below.</p>
    </section>
  );
}
