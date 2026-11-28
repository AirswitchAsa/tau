import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { laneLabel, timeSpan } from "./annotations";
import { Icon } from "./icons";
import type { Annotation } from "./types";

export function Notes({
  annotations,
  active,
  onSelect,
  onEdit,
  onDelete,
  onCopy,
}: {
  annotations: Annotation[];
  active: string | null;
  onSelect: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onCopy: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector(`[data-id="${active}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  return (
    <aside className="notes">
      <header>
        <h2>Feedback</h2>
        {annotations.length > 0 && <span className="count">{annotations.length}</span>}
        <button
          className="ghost"
          disabled={!annotations.length}
          onClick={onCopy}
          title="Copy the feedback as Markdown"
        >
          <Icon name="copy" /> Copy
        </button>
      </header>
      {!annotations.length && (
        <p className="empty">
          Drag across any lane to mark a range. Click a lyric line or a note to mark just that.
          Press <kbd>M</kbd> to drop a marker while listening.
        </p>
      )}
      <ol ref={list}>
        <AnimatePresence initial={false}>
          {annotations.map((a) => (
            <motion.li
              key={a.id}
              data-id={a.id}
              layout
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 520, damping: 38 }}
              className={a.id === active ? "note active" : "note"}
              onClick={() => onSelect(a.id)}
            >
              <div className="where">
                <b>{laneLabel(a.lane)}</b>
                <span>{a.bars}</span>
                <span>{timeSpan(a)}</span>
              </div>
              {editing === a.id ? (
                <textarea
                  autoFocus
                  defaultValue={a.text}
                  rows={3}
                  onClick={(event) => event.stopPropagation()}
                  onBlur={() => setEditing(null)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setEditing(null);
                    else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      const text = event.currentTarget.value.trim();
                      if (text) onEdit(a.id, text);
                      setEditing(null);
                    }
                  }}
                />
              ) : (
                <p className="text">{a.text}</p>
              )}
              {a.context && <p className="context">{a.context}</p>}
              <div className="actions">
                <button
                  title="Edit"
                  onClick={(event) => {
                    event.stopPropagation();
                    setEditing(a.id);
                  }}
                >
                  <Icon name="edit" size={13} />
                </button>
                <button
                  title="Delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(a.id);
                  }}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </aside>
  );
}
