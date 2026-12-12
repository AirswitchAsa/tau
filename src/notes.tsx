import { useEffect, useMemo, useRef, useState } from "react";
import { contextItems, laneLabel, timeSpan } from "./annotations";
import type { Draft } from "./draw";
import { barRange } from "./time";
import type { Annotation, Version } from "./types";

function Location({ mark, bars }: { mark: Draft; bars: string }) {
  return (
    <span className="where">
      <time>{timeSpan(mark)}</time>
      <span>{mark.lane === "mix" ? "Song" : laneLabel(mark.lane)}</span>
      {bars && (
        <span>
          {bars.includes("–") ? "Bars" : "Bar"} {bars}
        </span>
      )}
    </span>
  );
}

export function Composer({
  version,
  draft,
  saving,
  looping,
  lead,
  onLead,
  onSave,
  onCancel,
  onLoop,
  onReplay,
}: {
  version: Version;
  draft: Draft | Annotation;
  saving: boolean;
  looping: boolean;
  lead: number;
  onLead: () => void;
  onSave: (text: string) => void;
  onCancel: () => void;
  onLoop: () => void;
  onReplay: () => void;
}) {
  const [text, setText] = useState("text" in draft ? draft.text : "");
  const excerpt = useMemo(() => {
    const { section, pitches, lines } = contextItems(version, draft.lane, draft);
    return [pitches, ...lines.map((line) => line.text)].filter(Boolean).join(" · ") || section;
  }, [version, draft]);
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() && !saving) onSave(text.trim());
      }}
    >
      <header>
        <Location mark={draft} bars={barRange(version, draft.start, draft.end)} />
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onReplay}
          title={
            draft.start === draft.end ? "Play from just before the mark" : "Play from the selection"
          }
        >
          Replay
        </button>
      </header>
      {excerpt && (
        <p className="excerpt" title={excerpt}>
          {excerpt}
        </p>
      )}
      <textarea
        autoFocus
        rows={3}
        aria-label="Comment"
        aria-describedby="writing-hint"
        readOnly={saving}
        value={text}
        placeholder="What do you hear?"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape" && !saving) onCancel();
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <footer>
        {draft.end > draft.start && (
          <button type="button" aria-pressed={looping} onClick={onLoop}>
            Loop
          </button>
        )}
        {looping && version.tempo && version.meter && (
          <button type="button" onClick={onLead}>
            {lead ? `+${lead} bar${lead === 1 ? "" : "s"}` : "Lead-in"}
          </button>
        )}
        <button type="button" className="cancel" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={saving || !text.trim()}
          title="Enter to save, Shift+Enter for a new line"
        >
          {saving ? (
            "Saving…"
          ) : (
            <>
              Save <span aria-hidden="true">↵</span>
            </>
          )}
        </button>
      </footer>
      <span hidden id="writing-hint">
        Enter to save, Shift+Enter for a new line, Escape to cancel.
      </span>
    </form>
  );
}

export function Notes({
  annotations,
  active,
  saving,
  onSelect,
  onEdit,
  onDelete,
}: {
  annotations: Annotation[];
  active: string | null;
  saving: boolean;
  onSelect: (id: string) => void;
  onEdit: (note: Annotation) => void;
  onDelete: (id: string) => void;
}) {
  const selected = useRef<HTMLLIElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!annotations.length)
    return (
      <p className="empty">
        Press <kbd>M</kbd> as you listen, or drag across a track to mark a passage. You can also click a
        lyric or a note in the score.
      </p>
    );
  return (
    <ol className="notes">
      {annotations.map((a) => (
        <li
          key={a.id}
          className={a.id === active ? "note active" : "note"}
          ref={a.id === active ? selected : null}
        >
          <button className="jump" onClick={() => onSelect(a.id)}>
            <Location mark={a} bars={a.bars} />
            <span className="text">{a.text}</span>
          </button>
          <div className="actions">
            {a.context && (
              <span className="context" title={a.context}>
                {a.context}
              </span>
            )}
            <button disabled={saving} onClick={() => onEdit(a)}>
              Edit
            </button>
            <button disabled={saving} onClick={() => onDelete(a.id)}>
              Delete
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}
