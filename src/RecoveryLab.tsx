import { useRef, useState } from "react";
import type { LabResult } from "./types";
import { boundaries } from "./boundaries";
import { pageName, shortKey } from "./pages";
import { Icon } from "./Icon";
import { StopComparison } from "./StopComparison";

export function RecoveryLab({
  error,
  disabled,
  running,
  run,
}: {
  error: string;
  disabled: boolean;
  running: boolean;
  run: (
    points: string[],
    scenario: string,
    acceptReceipt: (receipt: LabResult) => void,
    signal: AbortSignal,
  ) => Promise<void>;
}) {
  const [boundary, setBoundary] = useState("after_commit_return");
  const [workload, setWorkload] = useState("root_split");
  const [reports, setReports] = useState<LabResult[]>([]);
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<"single" | "pair" | "all">("single");
  const [other, setOther] = useState("after_frame");
  const all = mode === "all";
  function choose(point: string) {
    if (point === other) setOther(boundary);
    setBoundary(point);
  }
  const [stopped, setStopped] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const scenario = boundaries.find((point) => point.boundary === boundary)!;
  const result = reports.find((r) => r.run_id === selected) ?? reports.at(-1);
  const start = (next: typeof mode) => {
    setReports([]);
    setSelected("");
    setMode(next);
    setStopped(false);
    controller.current = new AbortController();
    void run(
      boundaries
        .filter(
          (p) =>
            next === "all" ||
            p.boundary === boundary ||
            (next === "pair" && p.boundary === other),
        )
        .map((p) => p.boundary),
      workload,
      (receipt) => setReports((prev) => [...prev, receipt]),
      controller.current.signal,
    );
  };
  const progress = running
    ? stopped
      ? "Stopping after this trial"
      : `Running ${Math.min(reports.length + 1, boundaries.length)} of ${boundaries.length}`
    : error
      ? "Interrupted"
      : reports.length === boundaries.length
        ? "Complete"
        : "Stopped";
  return (
    <section className="recovery-lab" aria-labelledby="lab-heading">
      <div className="lab-intro">
        <h2 id="lab-heading">What survives a crash?</h2>
        <p>
          Stop a disposable worker during a two-record write. Reopen its files
          and check every key and value.
        </p>
        <label className="lab-workload" htmlFor="lab-workload">
          Workload
          <select
            id="lab-workload"
            value={workload}
            disabled={running}
            onChange={(e) => setWorkload(e.target.value)}
          >
            <option value="root_split">Root split · 116 → 118 records</option>
            <option value="leaf_split">First split · 3 → 5 records</option>
          </select>
        </label>
        <div className="lab-scenarios" role="group" aria-label="Crash boundary">
          {boundaries
            .filter((s) => s.quick)
            .map((s, i) => (
              <button
                key={s.boundary}
                aria-pressed={boundary === s.boundary}
                disabled={running}
                onClick={() => choose(s.boundary)}
              >
                <span>0{i + 1}</span>
                {s.name}
              </button>
            ))}
        </div>
        <label className="lab-workload">
          Exact stop point
          <select
            value={boundary}
            disabled={running}
            onChange={(e) => choose(e.target.value)}
          >
            {boundaries.map((item, i) => (
              <option key={item.boundary} value={item.boundary}>
                {i + 1}. {item.name}
              </option>
            ))}
          </select>
        </label>
        <p className="scenario-description">{scenario.detail}</p>
        <button
          className="lab-run"
          disabled={disabled}
          onClick={() => start("single")}
        >
          {running && mode === "single"
            ? "Terminating and recovering…"
            : "Run crash & recover"}
          <span aria-hidden="true">↗</span>
        </button>
        <label className="lab-workload pair-select">
          Compare with
          <select
            value={other}
            disabled={running}
            onChange={(e) => setOther(e.target.value)}
          >
            {boundaries.map((item, i) => (
              <option
                key={item.boundary}
                value={item.boundary}
                disabled={item.boundary === boundary}
              >
                {i + 1}. {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="lab-sweep"
          disabled={disabled}
          onClick={() => start("pair")}
        >
          <Icon name="compare" />
          {running && mode === "pair" ? "Comparing stops…" : "Run both stops"}
        </button>
        {running && all ? (
          <button
            className="lab-sweep"
            disabled={stopped}
            onClick={() => {
              controller.current?.abort();
              setStopped(true);
            }}
          >
            Stop after this trial
          </button>
        ) : (
          <button
            className="lab-sweep"
            onClick={() => start("all")}
            disabled={disabled}
          >
            <Icon name="compare" /> Compare all {boundaries.length} stops
          </button>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <small className="lab-limit">
          Each trial creates a separate database and stops its worker process.
          These tests do not simulate physical power loss.
        </small>
      </div>
      <div className="trial-results">
        {mode === "pair" &&
          (reports.length === 2 && result ? (
            <StopComparison
              pair={[reports[0], reports[1]]}
              selected={result}
              onSelect={setSelected}
            />
          ) : (
            <p role="status" className="pair-progress">
              {error ? "Comparison interrupted" : "Running two stops"} ·{" "}
              {reports.length}/2 verified
            </p>
          ))}
        {all && (
          <section className="sweep" aria-label="Crash comparison">
            <header>
              <h3>Crash comparison</h3>
              <span role="status">
                {progress} · {reports.length}/{boundaries.length} verified
              </span>
            </header>
            <div className="trial-table">
              <div className="trial-head">
                <span>Stop point</span>
                <span>Reply</span>
                <span>Batch</span>
                <span>Replayed</span>
              </div>
              {reports.map((r, i) => (
                <button
                  key={r.run_id}
                  aria-pressed={result === r}
                  onClick={() => setSelected(r.run_id)}
                  title={r.paused_at}
                >
                  <span>
                    {i + 1}. {boundaries[i].name}
                  </span>
                  <span>{r.commit_returned ? "Yes" : "No"}</span>
                  <span data-found={r.outcome === "batch_recovered"}>
                    {r.outcome === "batch_recovered" ? "Both" : "Neither"}
                  </span>
                  <span>{r.snapshot.recovery.replayed_transactions}</span>
                </button>
              ))}
            </div>
            <p>
              Reply shows whether commit returned. Replayed counts log
              transactions applied on reopen. Select a stop to see its receipt.
            </p>
          </section>
        )}
        <div className="lab-console" aria-live="polite" aria-busy={running}>
          <div className="console-bar">
            <span className="console-lights" aria-hidden="true">
              ● ● ●
            </span>
            <span>RECOVERY RECEIPT</span>
            <span>{running ? "RUNNING" : result ? "VERIFIED" : "READY"}</span>
          </div>
          {result ? (
            <div className="lab-result" key={result.run_id}>
              <div className="receipt-status">
                <span>
                  <Icon name="tick" />
                </span>
                <div>
                  <small>
                    {boundaries
                      .find((s) => s.boundary === result.boundary)
                      ?.name.toUpperCase()}{" "}
                    ·{" "}
                    {result.scenario === "root_split"
                      ? "ROOT SPLIT"
                      : "FIRST SPLIT"}
                  </small>
                  <h3>
                    {result.outcome === "batch_recovered"
                      ? "The whole batch survived."
                      : "No partial batch escaped."}
                  </h3>
                </div>
              </div>
              <dl className="receipt-facts">
                <div>
                  <dt>PROCESS</dt>
                  <dd>PID {result.process_id} · terminated</dd>
                </div>
                <div>
                  <dt>COMMIT RETURNED</dt>
                  <dd>{result.commit_returned ? "Yes" : "No"}</dd>
                </div>
                <div>
                  <dt>TAIL DISCARDED</dt>
                  <dd>
                    {result.snapshot.recovery.discarded_tail_bytes.toLocaleString()}{" "}
                    bytes
                  </dd>
                </div>
                <div>
                  <dt>RECOVERED STATE</dt>
                  <dd>Generation {result.snapshot.generation}</dd>
                </div>
                <div>
                  <dt>TREE HEIGHT</dt>
                  <dd>
                    {result.baseline.tree_height} →{" "}
                    {result.snapshot.tree_height} levels
                  </dd>
                </div>
                <div>
                  <dt>NODE PAGES</dt>
                  <dd>
                    {result.baseline.page_count} → {result.snapshot.page_count}
                  </dd>
                </div>
                <div>
                  <dt>ROOT PAGE</dt>
                  <dd>
                    {pageName(result.baseline.root_page_id)} →{" "}
                    {pageName(result.snapshot.root_page_id)}
                  </dd>
                </div>
                <div>
                  <dt>VERIFIED RECORDS</dt>
                  <dd>{result.verified_records} · every key and value</dd>
                </div>
              </dl>
              <div className="receipt-records">
                <div>
                  <span>KEY</span>
                  <span>AFTER REOPEN</span>
                </div>
                {result.attempted.map((r) => (
                  <div key={r.key}>
                    <strong title={r.key}>{shortKey(r.key)}</strong>
                    <code>
                      {r.found
                        ? `${r.value_bytes?.toLocaleString()} B · ${pageName(r.page_id ?? 0)}`
                        : "Absent"}
                    </code>
                  </div>
                ))}
              </div>
              <p className="receipt-foot">
                {result.outcome === "batch_recovered"
                  ? "Both records and every page in the split recovered together."
                  : "Both attempted records are absent. The original tree is intact."}{" "}
                All {result.baseline.record_count} baseline records survived.
              </p>
              <details>
                <summary>Inspect the evidence</summary>
                <p className="evidence-path">{result.database_path}</p>
                <pre>
                  {JSON.stringify(
                    {
                      run: result.run_id,
                      boundary: result.boundary,
                      paused_at: result.paused_at,
                      scenario: result.scenario,
                      baseline: result.baseline,
                      attempted: result.attempted,
                      state_crc32: result.snapshot.state_checksum,
                      exit: result.process_exit,
                      recovery: result.snapshot.recovery,
                    },
                    null,
                    2,
                  )}
                </pre>
              </details>
            </div>
          ) : (
            <div className="lab-ready">
              <div className="terminal-prompt">$ walnut lab</div>
              <p>
                Start with{" "}
                {workload === "root_split"
                  ? "116 saved records across 59 pages"
                  : "3 saved records in one leaf"}
                .
              </p>
              <p>
                Insert <b>two 1,000-byte values</b>. Trigger{" "}
                {workload === "root_split"
                  ? "a leaf split, a branch split, and a new root"
                  : "a leaf split and a new root"}
                .
              </p>
              <p>Stop the worker. Reopen the files.</p>
              <span>The result here comes from the recovered database.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
