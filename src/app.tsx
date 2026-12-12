import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getScore, getVersion, getWork, saveAnnotations } from "./api";
import { makeAnnotation, timeSpan, toMarkdown } from "./annotations";
import type { Draft } from "./draw";
import type { Film } from "./film";
import { Icon } from "./icons";
import { Loader } from "./loader";
import { frames, useFrame } from "./frame";
import { Composer, Notes } from "./notes";
import { Overview } from "./overview";
import { Versions, Theme } from "./sidebar";
import { Stage } from "./stage";
import { barBeat, barRange, barSeconds, clock } from "./time";
import { Timeline } from "./timeline";
import { Transport } from "./transport";
import type { Annotation, Version, Work } from "./types";
import { toVersion, videoWarning } from "./version";
import { View } from "./view";

const SHORTCUTS = [
  ["Space", "Play or pause"],
  ["← →", "Previous or next bar"],
  ["⇧← ⇧→", "Previous or next section"],
  ["M", "Mark the playhead"],
  ["L", "Loop the selected range"],
  ["⇧L", "Cycle loop lead-in"],
  ["F", "Follow the playhead"],
  ["+ −", "Zoom, or pinch"],
  ["Swipe", "Pan sideways"],
  ["⌥ Drag", "Mark without snapping"],
  ["Esc", "Clear selection and loop"],
] as const;

type Toast = {
  message: string;
  action?: { label: string; run: () => void };
  sticky?: boolean;
  saveError?: boolean;
};
const TOAST_MS = 2400;
const ACTION_TOAST_MS = 12000;
const POLL_MS = 4000;
const SECONDS_STEP = 5;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && /^(TEXTAREA|INPUT)$/.test(target.tagName);

async function openVersion(name: string, transport: Transport) {
  const described = await getVersion(name);
  const [score, mix] = await Promise.all([
    described.score ? getScore(name, described.score) : null,
    transport.decode(name, described.mix),
  ]);
  return {
    version: toVersion(described, score, mix.duration),
    mix,
    annotations: described.annotations,
  };
}

export function App() {
  const transport = useMemo(() => new Transport(), []);
  const view = useMemo(() => new View(), []);
  // For agents checking sync and frame cost from the console.
  useEffect(() => void Object.assign(window, { tau: { transport, view, frames } }), [transport, view]);
  const state = useSyncExternalStore(transport.subscribe, transport.getState);
  const [work, setWork] = useState<Work | null>(null);
  const [name, setName] = useState(decodeURIComponent(location.hash.slice(1)));
  const [version, setVersion] = useState<Version | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | Annotation | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [, setFollowing] = useState(true);
  const [film, setFilm] = useState<Film | null>(null);
  const current = useRef("");
  const writing = useRef(false);
  writing.current = !!draft || saving;
  const [panel, setPanel] = useState<"info" | "feedback" | "keys" | null>(null);
  // Why the chosen version cannot be shown, when it cannot.
  const [problem, setProblem] = useState("");

  const say = useCallback((message: string, more: Omit<Toast, "message"> = {}) => {
    const next = { message, ...more };
    setToast(next);
    if (!more.sticky)
      window.setTimeout(
        () => setToast((now) => (now === next ? null : now)),
        more.action ? ACTION_TOAST_MS : TOAST_MS,
      );
  }, []);

  // The work on disk changes while the page is open: an agent packs a version, or pm stops.
  const known = useRef<Set<string> | null>(null);
  const lost = useRef(false);
  useEffect(() => {
    const check = () =>
      getWork().then(
        (loaded) => {
          setWork(loaded);
          if (lost.current) say("Connected again");
          lost.current = false;
          const names = loaded.versions.map((v) => v.name);
          const fresh = known.current && names.find((n) => !known.current!.has(n));
          known.current = new Set(names);
          if (fresh)
            say(`New version ${fresh}`, {
              action: {
                label: "Open",
                run: () => {
                  if (!writing.current) setName(fresh);
                  else say("Save or close your comment before switching.");
                },
              },
            });
          setName((now) => (names.includes(now) ? now : (names[0] ?? "")));
        },
        () => {
          if (!lost.current) say("Lost τ. Is `tau` still running?", { sticky: true });
          lost.current = true;
        },
      );
    void check();
    const timer = window.setInterval(() => document.hidden || void check(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [say]);

  useEffect(() => {
    if (!name || name === current.current) return;
    let stale = false;
    setProblem("");
    openVersion(name, transport)
      .then((opened) => {
        if (stale) return;
        if (writing.current && current.current) {
          setName(current.current);
          say("Save or close your comment before switching.");
          return;
        }
        transport.load(opened.version, opened.mix);
        view.reset(opened.version.duration);
        view.reveal(transport.time);
        current.current = name;
        setDraft(null);
        setActive(null);
        setVersion(opened.version);
        setAnnotations(opened.annotations);
      })
      .catch((error) => {
        if (stale) return;
        if (current.current) {
          say(`Cannot open ${name}: ${error.message}`);
          setName(current.current);
        } else setProblem(`Cannot open ${name}: ${error.message}`);
      });
    return () => void (stale = true);
  }, [name, transport, view, say]);

  useEffect(() => {
    if (!version) return;
    history.replaceState(null, "", `#${encodeURIComponent(version.name)}`);
    document.title = `${work?.title} / ${version.name} · τ`;
  }, [version, work?.title]);

  useEffect(() => {
    if (state.error) say(state.error);
  }, [state.error, say]);

  const onVideoDuration = useCallback(
    (seconds: number) =>
      setVersion((now) => {
        const warning = now && videoWarning(seconds, now.duration);
        return now && warning && !now.warnings.includes(warning)
          ? { ...now, warnings: [...now.warnings, warning] }
          : now;
      }),
    [],
  );

  useEffect(() => void (view.held = !!draft), [draft, view]);

  const followShown = useRef(true);
  useFrame((now) => {
    transport.tick();
    view.update(transport.time, transport.getState().playing, now);
    // Panning turns following off inside the view; the button must show it.
    if (view.follow !== followShown.current) setFollowing((followShown.current = view.follow));
  });

  async function commit(next: Annotation[]) {
    if (!version || saving) return false;
    setSaving(true);
    setToast((now) => (now?.saveError ? null : now));
    try {
      const sorted = [...next].sort((a, b) => a.start - b.start || a.end - b.end);
      await saveAnnotations(version.name, sorted);
      setAnnotations(sorted);
      setWork(
        (before) =>
          before && {
            ...before,
            versions: before.versions.map((v) =>
              v.name === version.name ? { ...v, annotations: sorted.length } : v,
            ),
          },
      );
      return true;
    } catch (error) {
      say(`Not saved: ${error instanceof Error ? error.message : error}`, { saveError: true });
      return false;
    } finally {
      setSaving(false);
    }
  }

  const follow = useCallback(
    (on: boolean) => {
      view.follow = on;
      if (on) view.reveal(transport.time);
      setFollowing(on);
    },
    [view, transport],
  );
  const seek = useCallback(
    (seconds: number) => {
      transport.seek(seconds);
      view.follow = true;
      view.reveal(transport.time);
    },
    [transport, view],
  );
  const select = useCallback(
    (id: string) => {
      setActive(id);
      const found = annotations.find((a) => a.id === id);
      if (found) seek(found.start);
    },
    [annotations, seek],
  );
  const copy = useCallback(
    (text: string, message: string) =>
      navigator.clipboard.writeText(text).then(
        () => say(message),
        () => say("The browser refused to copy."),
      ),
    [say],
  );

  const cycleLead = () => {
    if (state.loop && version && barSeconds(version))
      transport.setLoop(state.loop, (state.lead + 1) % 3);
  };
  const begin = (mark: Draft | Annotation) => {
    if (draft || saving) return;
    if (panel === "keys") setPanel(null);
    setActive("id" in mark ? mark.id : null);
    setDraft(mark);
  };
  const marker = () => {
    const time = transport.time;
    begin({ lane: "mix", start: time, end: time });
  };
  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (!version || event.isComposing || typing(event.target) || event.metaKey || event.ctrlKey) return;
    // Without a tempo there are no bars: the arrows step by a few seconds.
    const bar = barSeconds(version) ?? SECONDS_STEP;
    const time = transport.time;

    const actions: Record<string, () => void> = {
      " ": () => {
        if (!state.playing) follow(true);
        transport.toggle();
      },
      ArrowLeft: () =>
        event.shiftKey ? stepSection(-1) : seek((Math.ceil(time / bar - 0.2) - 1) * bar),
      ArrowRight: () =>
        event.shiftKey ? stepSection(1) : seek((Math.floor(time / bar + 0.001) + 1) * bar),
      Home: () => seek(0),
      m: marker,
      f: () => follow(true),
      "?": () => {
        if (!draft) setPanel(panel === "keys" ? null : "keys");
      },
      l: () => {
        if (event.shiftKey) return cycleLead();
        const range = draft ?? annotations.find((a) => a.id === active);
        transport.setLoop(
          state.loop || !range || range.end <= range.start
            ? null
            : { start: range.start, end: range.end },
        );
      },
      "=": () => view.zoom(0.7, time),
      "+": () => view.zoom(0.7, time),
      "-": () => view.zoom(1 / 0.7, time),
      Escape: () => {
        if (draft) {
          if (!saving) setDraft(null);
          return;
        }
        if (panel) return setPanel(null);
        setActive(null);
        transport.setLoop(null);
      },
    };
    const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  function stepSection(direction: number) {
    if (!version) return;
    const bar = barSeconds(version);
    const starts = bar ? version.sections.map((s) => (s.bar - 1) * bar) : [];
    const time = transport.time;
    if (!starts.length) return seek(time + direction * SECONDS_STEP);
    seek(
      direction < 0
        ? (starts.findLast((s) => s < time - 0.5) ?? 0)
        : (starts.find((s) => s > time + 0.01) ?? time),
    );
  }

  if (!work) return <div className="splash">{toast ? toast.message : <Loader />}</div>;
  const looping = !!draft && state.loop?.start === draft.start && state.loop.end === draft.end;
  const hasLyricsOrSections = !!(version?.lyrics.length || version?.sections.length);
  const showInfo = panel === "info" || (!panel && !hasLyricsOrSections);
  const pending = draft && !("id" in draft) ? draft : null;
  const versions = (
    <Versions
      work={work}
      selected={name}
      onSelect={(next) => {
        if (writing.current) return say("Save or close your comment before switching.");
        setName(next);
      }}
    />
  );
  return (
    <div className="app">
      {version ? (
        <main
          className={
            version.name !== name
              ? "busy"
              : !version.video && !version.lyrics.length && !version.parts.length
                ? "mix-only"
                : undefined
          }
        >
          <div className="stage">
            {versions}
            <div className="title">
              <h1
                style={
                  { "--letters": Math.max(6, Array.from(work.title).length) } as React.CSSProperties
                }
              >
                {work.title}
              </h1>
              <div className="meta">
                {version.tempo && <span>{+version.tempo.toFixed(2)} bpm</span>}
                {version.meter && <span>{version.meter.join("/")}</span>}
                <span>{clock(version.duration, false)}</span>
              </div>
            </div>
            <div className="transport">
              <button
                className="play"
                aria-label={state.playing ? "Pause" : "Play"}
                onClick={() => {
                  if (!state.playing) follow(true);
                  transport.toggle();
                }}
              >
                <Icon name={state.playing ? "pause" : "play"} size={25} />
              </button>
              <Readout key={version.name} version={version} transport={transport} />
              <button
                className="mark"
                onClick={marker}
                disabled={!!draft || saving}
                title="Mark the playhead (M)"
                aria-keyshortcuts="M"
              >
                Mark
              </button>
            </div>
            {!draft && (
              <nav className="tools" aria-label="Song details">
                {panel === "keys" ? (
                  <>
                    <span>Keyboard shortcuts</span>
                    <button onClick={() => setPanel(null)}>Close</button>
                  </>
                ) : (
                  <>
                    {hasLyricsOrSections && (
                      <button aria-pressed={panel === null} onClick={() => setPanel(null)}>
                        {version.lyrics.length ? "Lyrics" : "Section"}
                      </button>
                    )}
                    <button
                      className="feedback"
                      aria-pressed={panel === "feedback"}
                      onClick={() => setPanel("feedback")}
                    >
                      Feedback{annotations.length > 0 && <sup>{annotations.length}</sup>}
                    </button>
                    <button
                      className={version.warnings.length ? "warning" : "info"}
                      aria-pressed={showInfo}
                      onClick={() => setPanel("info")}
                    >
                      {version.warnings.length ? "Warnings" : "Info"}
                    </button>
                    {panel === "feedback" && annotations.length > 0 && (
                      <button
                        className="copy"
                        title="Copy all feedback as Markdown"
                        onClick={() =>
                          copy(toMarkdown(work.title, version.name, annotations), "Copied the feedback")
                        }
                      >
                        Copy
                      </button>
                    )}
                  </>
                )}
              </nav>
            )}
            <Stage
              key={version.name}
              version={version}
              transport={transport}
              onFilm={setFilm}
              onVideoDuration={onVideoDuration}
              onSeek={seek}
            >
              {draft ? (
                <Composer
                  version={version}
                  draft={draft}
                  saving={saving}
                  lead={state.lead}
                  onLead={cycleLead}
                  looping={looping}
                  onLoop={() => transport.setLoop(looping ? null : draft)}
                  onReplay={() => {
                    const before = draft.start === draft.end ? (barSeconds(version) ?? 2) : 0;
                    seek(looping && transport.loop ? transport.loop.start : draft.start - before);
                    transport.play();
                  }}
                  onSave={async (text) => {
                    const mark =
                      "id" in draft
                        ? { ...draft, text }
                        : makeAnnotation(version, draft.lane, draft, text);
                    const next =
                      "id" in draft
                        ? annotations.map((a) => (a.id === mark.id ? mark : a))
                        : [...annotations, mark];
                    if (await commit(next)) {
                      setActive(mark.id);
                      setDraft(null);
                    }
                  }}
                  onCancel={() => setDraft(null)}
                />
              ) : panel === "feedback" ? (
                <Notes
                  annotations={annotations}
                  active={active}
                  saving={saving}
                  onSelect={select}
                  onEdit={begin}
                  onDelete={async (id) => {
                    if ((await commit(annotations.filter((a) => a.id !== id))) && id === active)
                      setActive(null);
                  }}
                />
              ) : panel === "keys" ? (
                <dl className="help">
                  {SHORTCUTS.map(([keys, what]) => (
                    <div key={what}>
                      <dt>
                        <kbd>{keys}</kbd>
                      </dt>
                      <dd>{what}</dd>
                    </div>
                  ))}
                </dl>
              ) : showInfo ? (
                <div className="details">
                  <button
                    onClick={() => copy(`${work.title}/${version.name}`, "Copied version reference")}
                  >
                    Copy {work.title}/{version.name}
                  </button>
                  {version.warnings.map((w) => (
                    <p key={w} className="warning">
                      {w}
                    </p>
                  ))}
                  {version.note && <p>{version.note}</p>}
                </div>
              ) : null}
            </Stage>
          </div>
          <div className="song">
            <div className="skip">
              <button onClick={() => stepSection(-1)} title="Previous section">
                ←
              </button>
              <button onClick={() => stepSection(1)} title="Next section">
                →
              </button>
            </div>
            <Overview
              version={version}
              transport={transport}
              view={view}
              annotations={annotations}
              active={active}
              draft={pending}
              ready={!state.loading}
              onSeek={seek}
            />
          </div>
          <Timeline
            version={version}
            transport={transport}
            view={view}
            annotations={annotations}
            active={active}
            draft={draft}
            onDraft={begin}
            onSelect={(id) => {
              if (!draft) {
                setActive(id);
                setPanel("feedback");
              }
            }}
            onSeek={seek}
            film={film}
          />
          <footer className="desk">
            <div className="stems">
              {version.stems.length > 0 && (
                <>
                  <small>{state.loading ? "Loading" : "Solo"}</small>
                  <div>
                    {version.stems.map((stem) => (
                      <button
                        key={stem.name}
                        disabled={state.loading}
                        aria-pressed={state.solo.has(stem.name)}
                        onClick={() => void transport.toggleSolo(stem.name)}
                      >
                        {stem.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            {state.loop && !looping && (
              <div className="loop">
                <button onClick={() => transport.setLoop(null)} title="Stop looping">
                  Loop{" "}
                  {barSeconds(version)
                    ? barRange(version, state.loop.start, state.loop.end)
                    : timeSpan(state.loop)}{" "}
                  ×
                </button>
                {barSeconds(version) && (
                  <button onClick={cycleLead} title="Cycle loop lead-in (Shift+L)">
                    {state.lead ? `+${state.lead} bar${state.lead === 1 ? "" : "s"}` : "Lead-in"}
                  </button>
                )}
              </div>
            )}
            <div className="edit-tools">
              <button
                aria-pressed={view.follow}
                onClick={() => follow(!view.follow)}
                title="Follow the playhead (F)"
              >
                Follow
              </button>
              <button onClick={() => view.zoom(1 / 0.7, transport.time)} title="Zoom out (−)">
                −
              </button>
              <button onClick={() => view.zoom(0.7, transport.time)} title="Zoom in (+)">
                +
              </button>
            </div>
            <div className="utilities">
              <button
                className="keys"
                disabled={!!draft}
                title="Keyboard shortcuts (?)"
                aria-pressed={panel === "keys"}
                onClick={() => setPanel(panel === "keys" ? null : "keys")}
              >
                Keys
              </button>
              <Theme />
            </div>
          </footer>
        </main>
      ) : (
        <main className="splash">
          {versions}
          {problem ||
            (work.versions.length ? <Loader /> : "No versions yet. Add a folder with a mix in it.")}
        </main>
      )}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.message}
            className="toast"
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            {toast.message}
            {toast.action && (
              <button
                onClick={() => {
                  toast.action!.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Time and bar, written straight to the page every frame. */
function Readout({ version, transport }: { version: Version; transport: Transport }) {
  const time = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const shown = useRef(-1);
  useFrame(() => {
    const now = Math.floor(transport.time * 10);
    if (now === shown.current) return;
    shown.current = now;
    time.current!.textContent = clock(transport.time);
    bar.current!.textContent = barBeat(version, transport.time);
  });
  return (
    <div className="readout">
      <span ref={time} className="time" />

      <span ref={bar} className="barbeat" />
    </div>
  );
}
