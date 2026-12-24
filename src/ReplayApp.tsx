import { useCallback, useEffect, useMemo, useState } from "react";
import { validateLabResult, validateStory } from "./protocol";
import { RecordedStops } from "./RecordedStops";
import { boundaries } from "./boundaries";
import type {
  LabResult,
  RecordedStory,
  StoryScenario,
  WalFrame,
} from "./types";
import { Experiments, StorySource } from "./Experiments";
import { RecordedTimeline } from "./Timeline";
import { Structure } from "./Structure";
import { Inspector } from "./Inspector";
import { DurabilityRail } from "./DurabilityRail";
import {
  OperationBar,
  storyHint,
  describeFrame,
  withChanges,
} from "./OperationBar";
import { useLogSelection } from "./inspection";
import { Header, Metrics } from "./Workspace";
import { brandMark } from "./Brand";
import "./lab.css";
import "./replay.css";

export interface ReplayBundle {
  schema_version: 1;
  source: {
    version: string;
    revision: string;
    dirty: boolean;
    captured_at: string;
    platform: string;
    executable_sha256: string;
    path_redaction: string;
  };
  stories: RecordedStory[];
  stops?: LabResult[];
  notices: string;
}

export function readBundle(input: unknown): ReplayBundle {
  if (!input || typeof input !== "object")
    throw new Error("Recording bundle is missing.");
  const value = input as ReplayBundle;
  if (
    value.schema_version !== 1 ||
    !Array.isArray(value.stories) ||
    value.stories.length !== 3 ||
    !value.source ||
    typeof value.source.version !== "string" ||
    !/^[a-f0-9]{40}$/.test(value.source.revision) ||
    typeof value.source.dirty !== "boolean" ||
    !/^[a-f0-9]{64}$/.test(value.source.executable_sha256) ||
    typeof value.source.captured_at !== "string" ||
    !Number.isFinite(Date.parse(value.source.captured_at)) ||
    typeof value.source.platform !== "string" ||
    value.source.platform.length > 80 ||
    typeof value.source.path_redaction !== "string" ||
    value.source.path_redaction.length > 1000 ||
    typeof value.notices !== "string" ||
    value.notices.length > 100_000
  ) {
    throw new Error("Recording bundle metadata is invalid or unsupported.");
  }
  const scenarios = new Set<StoryScenario>();
  for (const input of value.stories) {
    const story = validateStory(input);
    if (
      scenarios.has(story.scenario) ||
      story.source.engine_version !== value.source.version
    )
      throw new Error("Recording sources are inconsistent.");
    scenarios.add(story.scenario);
  }
  if (value.stops !== undefined) {
    const stops = value.stops;
    if (!Array.isArray(stops) || stops.length !== 2 * boundaries.length)
      throw new Error("Incomplete crash lab recording.");
    const runs = new Set<string>();
    for (const [i, input] of stops.entries()) {
      const result = validateLabResult(
        input,
        boundaries[i % boundaries.length].boundary,
        i < boundaries.length ? "root_split" : "leaf_split",
      );
      if (runs.has(result.run_id))
        throw new Error("Repeated crash lab receipt.");
      runs.add(result.run_id);
    }
  }
  return value;
}

export default function ReplayApp({ bundle }: { bundle: ReplayBundle }) {
  const [scenario, setScenario] = useState<StoryScenario>(() => {
    const selected = window.location.hash.slice(1);
    return selected === "recovery" || selected === "checkpoint"
      ? selected
      : "split";
  });
  const story = bundle.stories.find((story) => story.scenario === scenario)!;
  const [index, setIndex] = useState(0);
  const [page, setPage] = useState(story.frames[0].focus_page_id);
  const [key, setKey] = useState("");
  const [playing, setPlaying] = useState(false);
  const pause = useCallback(() => setPlaying(false), []);
  const [speed, setSpeed] = useState(1);
  const frame = story.frames[index];
  const snapshot = useMemo(
    () => ({
      ...frame.capture.snapshot,
      ...(frame.capture.pages.find((item) => item.page_id === page) ??
        frame.capture.pages.find(
          (item) => item.page_id === frame.focus_page_id,
        )!),
    }),
    [frame, page],
  );
  const stopped = frame.kind === "crashed";
  const operation = withChanges(
    describeFrame(frame),
    snapshot,
    story.frames[index - 1]?.capture.snapshot,
  );
  const { frame: selectedLog, selectFrame: selectLogFrame } = useLogSelection(
    snapshot,
    `${story.run_id}:${frame.id}`,
  );

  const seek = (next: number) => {
    const at = Math.max(0, Math.min(next, story.frames.length - 1));
    setPlaying(false);
    setIndex(at);
    setPage(story.frames[at].focus_page_id);
    setKey("");
  };
  const choose = (next: StoryScenario) => {
    const selected = bundle.stories.find((story) => story.scenario === next)!;
    setPlaying(false);
    setScenario(next);
    setIndex(0);
    setPage(selected.frames[0].focus_page_id);
    setKey("");
    window.history.replaceState(null, "", `#${next}`);
  };
  const selectPage = (id: number, selectedKey = "") => {
    selectLogFrame(undefined);
    setPlaying(false);
    setPage(id);
    setKey(selectedKey);
  };
  const chooseLog = (transaction: WalFrame) => {
    const id = transaction.page_ids.includes(snapshot.page_id)
      ? snapshot.page_id
      : (transaction.page_ids.find((id) => id !== 0) ?? 0);
    selectPage(id, id === snapshot.page_id ? key : "");
    selectLogFrame(transaction);
  };
  const watchSplit = () => {
    choose("split");
    setPlaying(true);
    document.getElementById("workspace")?.scrollIntoView({ block: "start" });
  };

  useEffect(() => {
    if (!playing) return;
    if (index === story.frames.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setIndex(index + 1);
      setPage(story.frames[index + 1].focus_page_id);
      setKey("");
    }, 2400 / speed);
    return () => clearTimeout(timer);
  }, [playing, story, index, speed]);

  useEffect(() => {
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);

  return (
    <div className="lab replay-lab">
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>

      <Header watchSplit={watchSplit} onHelp={pause} />
      <main id="workspace" tabIndex={-1}>
        <OperationBar
          operation={operation}
          name={story.title}
          hint={storyHint(frame)}
          metrics={<Metrics snapshot={snapshot} recorded />}

          label="Current story step"
          badge="RECORDED"
          badgeTone={stopped ? "failed" : "checkpointed"}
          badgeNote={
            stopped
              ? "process terminated"
              : `step ${index + 1} of ${story.frames.length}`
          }
          notice={
            stopped ? (
              <>
                <strong className="story-stopped">
                  Process stopped · last captured state
                </strong>
                {story.process && (
                  <small className="story-process">
                    Child PID {story.process.process_id} ·{" "}
                    {story.process.process_terminated
                      ? "terminated and reaped"
                      : "exit not confirmed"}
                  </small>
                )}
              </>
            ) : null
          }
        />

        <div className="lab-grid" data-recorded={true}>
          <div className="lab-rail">
            <Experiments
              story={story}
              scenario={scenario}
              setScenario={choose}
              run={() => seek(0)}
              busy={false}
              connected={false}
              error=""
              recorded
            />
            {bundle.stops && (
              <RecordedStops stops={bundle.stops} pause={pause} />
            )}
            <RecordedTimeline
              story={story}
              index={index}
              playing={playing}
              speed={speed}
              setIndex={seek}
              onInspect={(step, id, key) => {
                seek(step);
                setPage(id);
                setKey(key);
                selectLogFrame(undefined);
              }}
              setPlaying={setPlaying}
              setSpeed={setSpeed}
            />
          </div>
          <div className="lab-stage" id="tree-stage">
            <Structure
              snapshot={snapshot}
              selectedPageId={snapshot.page_id}
              capturedPages={frame.capture.pages}
              previousPages={story.frames[index - 1]?.capture.pages}
              onSelect={selectPage}
              disabled={false}
              mode="replay"
              linkedFrame={selectedLog}
              selectedKey={key}
              clearLog={() => selectLogFrame(undefined)}
              operationKey={`${story.run_id}:${frame.id}`}
              pulseAllowed={!stopped}
            />
            <DurabilityRail
              snapshot={snapshot}
              disabled={false}
              selectPage={selectPage}
              selectedFrame={selectedLog}
              onSelectFrame={chooseLog}
            />
          </div>

          <Inspector
            snapshot={snapshot}
            selectedKey={key}
            onSelectKey={(value) => {
              selectLogFrame(undefined);
              setKey(value);
              setPlaying(false);
            }}
            onSelectPage={selectPage}
            mode="replay"
            selectedFrame={selectedLog}
            onSelectFrame={chooseLog}
          />
        </div>

        <StorySource story={story} />
        <details className="replay-provenance lab-advanced">
          <summary>
            Source, guarantees, and licenses
            <span>Where these bytes came from</span>
          </summary>
          <div className="replay-provenance-grid">
            <section>
              <h2>Captured from WALnut</h2>
              <dl>
                <dt>Version</dt>
                <dd>{bundle.source.version}</dd>
                <dt>Source revision</dt>
                <dd>
                  {bundle.source.revision}
                  {bundle.source.dirty
                    ? " · working tree changes"
                    : " · clean source"}
                </dd>
                <dt>Captured</dt>
                <dd>{bundle.source.captured_at}</dd>
                <dt>Platform</dt>
                <dd>{bundle.source.platform}</dd>
                <dt>Engine SHA256</dt>
                <dd>{bundle.source.executable_sha256}</dd>
              </dl>
              <p>{bundle.source.path_redaction}</p>
            </section>
            <section>
              <h2>What this demonstrates</h2>
              <p>
                The Rust engine writes changed pages and metadata into a
                checksummed log, syncs them, reads them back exactly, and only
                then acknowledges the batch. Recovery restores whole committed
                transactions and rejects incomplete ones.
              </p>
              <p>
                The recovery recording terminates a child process. It does not
                establish hardware power-loss survival. This file only replays
                captured operations.
              </p>
            </section>
          </div>
          <details>
            <summary>Third-party notices</summary>
            <pre>{bundle.notices}</pre>
          </details>
        </details>
      </main>

      <footer className="lab-footer">
        <span>
          <img src={brandMark} alt="" />A tiny database with its internals on
          display.
        </span>
        <span>
          REAL FILES <i /> CAPTURED BYTES <i /> WALnut
        </span>
      </footer>
    </div>
  );
}
