import { Icon } from "./Icon";
import type { RecordedStory, StoryScenario } from "./types";
import "./experiments.css";

export const scenarios: {
  id: StoryScenario;
  number: string;
  title: string;
  detail: string;
  lesson: string;
}[] = [
  {
    id: "split",
    number: "01",
    title: "A page splits",
    detail: "Follow two new records.",
    lesson:
      "Stage two puts, commit them as one transaction, then follow a lookup into the new leaf.",
  },
  {
    id: "recovery",
    number: "02",
    title: "A commit survives",
    detail: "Recover after a crash.",
    lesson:
      "Commit a batch, terminate the worker process, and reopen. Recovery replays the acknowledged transaction.",
  },
  {
    id: "checkpoint",
    number: "03",
    title: "The file catches up",
    detail: "Checkpoint the log.",
    lesson:
      "Move committed page images into the main database file, then reopen and verify the same records.",
  },
];

export function Experiments({
  story,
  scenario,
  setScenario,
  run,
  busy,
  connected,
  error,
  recorded = false,
}: {
  story: RecordedStory | null;
  scenario: StoryScenario;
  setScenario: (value: StoryScenario) => void;
  run: () => void;
  busy: boolean;
  connected: boolean;
  error: string;
  recorded?: boolean;
}) {
  const choice = scenarios.find((item) => item.id === scenario)!;
  return (
    <section className="experiments" aria-labelledby="experiments-title">
      <h2 id="experiments-title" className="kicker">
        Guided stories
      </h2>
      <div className="experiment-list" role="group" aria-label="Guided story">
        {scenarios.map((item) => (
          <button
            key={item.id}
            disabled={busy}
            aria-pressed={scenario === item.id}
            onClick={() => setScenario(item.id)}
          >
            <Icon name={item.id} size={20} />
            <span className="sr-only">{item.number} </span>
            <span className="experiment-body">
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </span>
            <Icon name="right" size={15} />
          </button>
        ))}
      </div>

      {!recorded && story?.scenario !== scenario && (
        <p className="experiment-brief">{choice.lesson}</p>
      )}
      {!recorded && (
        <button
          className="experiment-run"
          disabled={busy || !connected}
          onClick={run}
        >
          {busy
            ? "Capturing engine run…"
            : story?.scenario === scenario
              ? "Run story again"
              : "Run story"}
          <i aria-hidden="true">↗</i>
        </button>
      )}

      {!recorded && !story && (
        <p className="experiment-scope">
          Each run uses a disposable database. Your live data stays separate.
        </p>
      )}

      {error && (
        <p className="experiment-error" role="alert">
          {error}
          {story
            ? " Your previous recording is still available."
            : " Try running the story again."}
        </p>
      )}
    </section>
  );
}

export function StorySource({ story }: { story: RecordedStory }) {
  return (
    <details className="story-source lab-advanced">
      <summary>Recorded run evidence</summary>
      <dl>
        <dt>Run</dt>
        <dd>{story.run_id}</dd>
        <dt>Engine</dt>
        <dd>
          {story.source.engine_version} · storage v
          {story.source.storage_format_version} · page v
          {story.source.page_format_version}
        </dd>
        <dt>Database</dt>
        <dd>{story.source.database_path}</dd>
        <dt>Capture</dt>
        <dd>
          Verified snapshots taken after observable operations. The
          stopped-process step holds the last capture taken before termination.
        </dd>
        {story.process && (
          <>
            <dt>Process exit</dt>
            <dd>{story.process.process_exit}</dd>
            <dt>Failure model</dt>
            <dd>
              Process termination. Physical power loss is outside this
              experiment.
            </dd>
          </>
        )}
      </dl>
    </details>
  );
}
