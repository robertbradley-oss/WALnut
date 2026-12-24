import { useEffect, useRef, useState } from "react";
import { boundaries } from "./boundaries";
import { Icon } from "./Icon";
import { RecoveryReceipt } from "./RecoveryLab";
import { StopComparison } from "./StopComparison";
import type { LabResult } from "./types";
import "./recovery.css";

export function RecordedStops({
  stops,
  pause,
}: {
  stops: LabResult[];
  pause: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [workload, setWorkload] = useState("root_split");
  const [points, setPoints] = useState(() =>
    ["after_frame", "after_commit_return"].map((k) =>
      boundaries.findIndex((p) => p.boundary === k),
    ),
  );
  const [selected, setSelected] = useState(1);
  const trials = stops.filter((r) => r.scenario === workload);
  const [a, b] = points.map((i) => trials[i]);
  const pair: [LabResult, LabResult] = [a, b];
  const result = pair[selected];
  useEffect(() => {
    const open = () => {
      if (location.hash === "#crash-lab" && !dialog.current?.open) {
        pause();
        dialog.current?.showModal();
      }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [pause]);

  return (
    <>
      <button
        className="experiment-run open-stops"
        ref={trigger}
        aria-haspopup="dialog"
        onClick={() => {
          pause();
          dialog.current?.showModal();
        }}
      >
        <Icon name="compare" size={16} />
        Compare crash stops<i aria-hidden="true">↗</i>
      </button>
      <dialog
        ref={dialog}
        className="lab-dialog recorded-stops"
        aria-labelledby="stops-heading"
        onClose={() => {
          if (location.hash === "#crash-lab")
            history.replaceState(null, "", location.pathname + location.search);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <header>
          <h2 id="stops-heading">Recorded crash lab</h2>
          <button
            className="close-dialog"
            aria-label="Close crash lab"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="stops-content">
          <p>
            Compare two of 13 recorded stops. WALnut terminated a worker at each
            stop, reopened its database and checked every key.
          </p>
          <div className="stops-controls">
            <label className="lab-workload">
              Workload
              <select
                value={workload}
                onChange={(e) => setWorkload(e.target.value)}
              >
                <option value="root_split">Root split · 116 → 118</option>
                <option value="leaf_split">First split · 3 → 5</option>
              </select>
            </label>
            {pair.map((r, i) => (
              <label className="lab-workload" key={i}>
                {i === 0 ? "A · Earlier stop" : "B · Later stop"}
                <select
                  value={r.boundary}
                  onChange={(e) => {
                    const next = e.target.selectedIndex;
                    setPoints(
                      points.map((point, j) => (i === j ? next : point)),
                    );
                    setSelected(i);
                  }}
                >
                  {boundaries.map(({ boundary, name }, j) => (
                    <option
                      key={boundary}
                      value={boundary}
                      disabled={i === 0 ? j >= points[1] : j <= points[0]}
                    >
                      {j + 1}. {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="stops-results">
            <StopComparison
              pair={pair}
              selected={result}
              onSelect={(id) => setSelected(id === a.run_id ? 0 : 1)}
            />
            <RecoveryReceipt
              result={result}
              workload={workload}
              running={false}
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
