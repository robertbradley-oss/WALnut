import { useEffect } from "react";
import { CompareSteps } from "./CompareSteps";
import { Icon } from "./Icon";
import type { EngineEvent, RecordedStory } from "./types";
import { pageName } from "./pages";
import "./timeline.css";

/** Recorded frames as a transport: one completed engine operation per stop. */
export function RecordedTimeline({
  story,
  index,
  playing,
  speed,
  disabled = false,
  setIndex,
  setPlaying,
  setSpeed,
  onInspect,
}: {
  story: RecordedStory;
  index: number;
  playing: boolean;
  speed: number;
  disabled?: boolean;
  setIndex: (value: number) => void;
  setPlaying: (value: boolean) => void;
  setSpeed: (value: number) => void;
  onInspect: (step: number, id: number, key: string) => void;
}) {
  const last = story.frames.length - 1;
  function toggle() {
    if (index === last && !playing) setIndex(0);
    setPlaying(!playing);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        disabled ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing ||
        document.querySelector("dialog[open]")
      )
        return;
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.closest(
          "input,textarea,select,summary,a,[contenteditable],.page-map-strip,.structure-viewport,.inspector,#crash-lab,.console",
        )
      )
        return;
      if (event.key === " " && target.closest("button")) return;
      if (event.key === " ") {
        if (!event.repeat) toggle();
      } else if (event.key === "ArrowRight" && index < last)
        setIndex(index + 1);
      else if (event.key === "ArrowLeft" && index > 0) setIndex(index - 1);
      else return;
      event.preventDefault();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  });
  return (
    <section className="timeline playback" aria-label="Recorded playback">
      <div className="playback-title">
        <h2 className="kicker">Playback</h2>
        <span className="player-state num" aria-live="polite">
          {playing ? "PLAYING" : index === last ? "COMPLETE" : "PAUSED"} ·{" "}
          {index + 1}/{story.frames.length}
        </span>
      </div>
      <div className="timeline-controls">
        <button
          aria-label="Reset recording"
          title="Reset recording"
          disabled={disabled}
          onClick={() => setIndex(0)}
        >
          <Icon name="reset" size={17} />
        </button>
        <button
          aria-label="Previous step"
          title="Previous step (←)"
          disabled={disabled || index === 0}
          onClick={() => setIndex(index - 1)}
        >
          <Icon name="previous" size={17} />
        </button>
        <button
          className="timeline-play"
          disabled={disabled}
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play recording"}
          title={playing ? "Pause" : "Play recording"}
        >
          <Icon name={playing ? "pause" : "play"} size={16} />
          <span>{playing ? "Pause" : index === last ? "Replay" : "Play"}</span>
        </button>
        <button
          aria-label="Next step"
          title="Next step (→)"
          disabled={disabled || index === last}
          onClick={() => setIndex(index + 1)}
        >
          <Icon name="next" size={17} />
        </button>
        <select
          aria-label="Speed"
          value={speed}
          disabled={disabled}
          onChange={(event) => setSpeed(Number(event.target.value))}
        >
          <option value="0.5">0.5×</option>
          <option value="1">1×</option>
          <option value="2">2×</option>
        </select>
      </div>
      <ol className="timeline-steps">
        {story.frames.map((frame, position) => (
          <li
            key={frame.id}
            data-reached={position <= index || undefined}
            data-current={position === index || undefined}
            data-kind={frame.kind}
          >
            <button
              aria-label={`Step ${position + 1}: ${frame.title}`}
              aria-current={index === position ? "step" : undefined}
              disabled={disabled}
              onClick={() => setIndex(position)}
            >
              <span className="timeline-dot num" aria-hidden="true">
                {position < index ? (
                  <Icon name="tick" size={14} />
                ) : (
                  position + 1
                )}
              </span>
              <strong>
                {(
                  {
                    baseline: "Start",
                    staged: "Stage",
                    committed: "Commit",
                    crashed: "Stop",
                    recovered: "Recover",
                    lookup: "Lookup",
                    checkpointed: "Checkpoint",
                    reopened: "Reopen",
                  } as Record<string, string>
                )[frame.kind] ?? frame.kind}
              </strong>
              <small className="num">
                {frame.capture.snapshot.record_count} keys
              </small>
            </button>
          </li>
        ))}
      </ol>
      <CompareSteps
        key={story.run_id}
        story={story}
        index={index}
        disabled={disabled}
        pause={() => setPlaying(false)}
        onInspect={onInspect}
      />
    </section>
  );
}

/** The engine's own event stream for the live database. */
export function EventTimeline({
  events,
  missed,
  disabled,
  knownPage,
  selectPage,
}: {
  events: EngineEvent[];
  missed: number;
  disabled: boolean;
  knownPage: (id: number) => boolean;
  selectPage: (id: number) => void;
}) {
  const recent = events.slice(-6);
  return (
    <section className="timeline" aria-labelledby="events-title">
      <div className="timeline-head">
        <div>
          <span className="kicker">Engine timeline</span>
          <h2 id="events-title">What the engine reported, in order</h2>
        </div>
        <span className="timeline-note">
          Page links open that page in the current snapshot.
        </span>
      </div>

      {missed > 0 && (
        <p className="work-stream-gap" role="status">
          Timeline gap: {missed} events passed outside the retained window. The
          current snapshot is complete.
        </p>
      )}

      <ol className="event-list">
        {recent.map((event) => (
          <li key={`${event.session_id}:${event.sequence}`}>
            <span className="event-sequence num">
              {String(event.sequence).padStart(3, "0")}
            </span>
            <div>
              <strong>{event.kind.replaceAll("_", " ")}</strong>
              <p>{event.detail}</p>
            </div>
            <span className="event-generation num">G{event.generation}</span>
            {event.page_id !== null && knownPage(event.page_id) && (
              <button
                disabled={disabled}
                onClick={() => selectPage(event.page_id!)}
              >
                {pageName(event.page_id)} <i aria-hidden="true">↗</i>
              </button>
            )}
          </li>
        ))}
      </ol>

      <details className="event-all">
        <summary>All {events.length} retained events</summary>
        <ol className="event-list">
          {events.map((event) => (
            <li key={`${event.session_id}:${event.sequence}`}>
              <span className="event-sequence num">{event.sequence}</span>
              <div>
                <strong>{event.kind.replaceAll("_", " ")}</strong>
                <p>{event.detail}</p>
              </div>
              <span className="event-generation num">G{event.generation}</span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
