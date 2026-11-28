import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getScore, getVersion, getWork, saveAnnotations } from "./api";
import { makeAnnotation, timeSpan, toMarkdown } from "./annotations";
import type { Draft } from "./draw";
import { Icon } from "./icons";
import { Loader } from "./loader";
import { frames, useFrame } from "./frame";
import { Notes } from "./notes";
import { Overview } from "./overview";
import { Sidebar } from "./sidebar";
import { Stage } from "./stage";
import { barBeat, barSeconds, clock, sectionAt } from "./time";
import { Timeline } from "./timeline";
import { Transport } from "./transport";
import type { Annotation, Version, Work } from "./types";
import { toVersion, videoWarning } from "./version";
import { View } from "./view";

const SHORTCUTS = [
  ["Space", "Play or pause"],
  ["← →", "Previous or next bar"],
  ["⇧← ⇧→", "Previous or next section"],
  ["M", "Marker at the playhead"],
  ["L", "Loop the selected range"],
  ["F", "Follow the playhead"],
  ["+ −", "Zoom, or pinch"],
  ["Swipe", "Pan sideways"],
  ["⌥ Drag", "Mark without snapping"],
  ["Esc", "Clear selection and loop"],
] as const;

type Toast = { message: string; action?: { label: string; run: () => void }; sticky?: boolean };
const TOAST_MS = 2400;
const ACTION_TOAST_MS = 12000;
const POLL_MS = 4000;
const SECONDS_STEP = 5;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && /^(TEXTAREA|INPUT)$/.test(target.tagName);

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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [, setFollowing] = useState(true);
  const [help, setHelp] = useState(false);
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
            say(`New version ${fresh}`, { action: { label: "Open", run: () => setName(fresh) } });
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
    if (!name) return;
    let stale = false;
    history.replaceState(null, "", `#${encodeURIComponent(name)}`);
    setDraft(null);
    setActive(null);
    setProblem("");
    (async () => {
      const described = await getVersion(name);
      const [score, duration] = await Promise.all([
        described.score ? getScore(name, described.score) : null,
        transport.load(described),
      ]);
      if (stale) return;
      if (duration === null) throw new Error(transport.getState().error || "no audio");
      view.reset(duration);
      setVersion(toVersion(described, score, duration));
      setAnnotations(described.annotations);
    })().catch((error) => {
      if (stale) return;
      setVersion(null);
      setProblem(`Cannot open ${name}: ${error.message}`);
    });
    return () => void (stale = true);
  }, [name, transport, view, say]);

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

  const commit = useCallback(
    (next: Annotation[]) => {
      if (!version) return;
      const sorted = [...next].sort((a, b) => a.start - b.start || a.end - b.end);
      setAnnotations(sorted);
      saveAnnotations(version.name, sorted)
        .then(() =>
          setWork(
            (before) =>
              before && {
                ...before,
                versions: before.versions.map((v) =>
                  v.name === version.name ? { ...v, annotations: sorted.length } : v,
                ),
              },
          ),
        )
        .catch((error) => {
          say(`Not saved: ${error.message}`);
          void getVersion(version.name).then((loaded) => setAnnotations(loaded.annotations));
        });
    },
    [version, say],
  );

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

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (!version || typing(event.target) || event.metaKey || event.ctrlKey) return;
    // Without a tempo there are no bars: the arrows step by a few seconds.
    const bars = barSeconds(version);
    const bar = bars ?? SECONDS_STEP;
    const time = transport.time;
    const starts = bars ? version.sections.map((s) => (s.bar - 1) * bars) : [];
    const actions: Record<string, () => void> = {
      " ": () => {
        if (!state.playing) follow(true);
        transport.toggle();
      },
      ArrowLeft: () =>
        seek(
          event.shiftKey
            ? (starts.findLast((s) => s < time - 0.5) ?? 0)
            : (Math.ceil(time / bar - 0.2) - 1) * bar,
        ),
      ArrowRight: () =>
        seek(
          event.shiftKey
            ? (starts.find((s) => s > time + 0.01) ?? time)
            : (Math.floor(time / bar + 0.001) + 1) * bar,
        ),
      Home: () => seek(0),
      m: () => setDraft({ lane: "mix", start: time, end: time }),
      f: () => follow(true),
      l: () => {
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
        setDraft(null);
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

  if (!work) return <div className="splash">{toast ? toast.message : <Loader />}</div>;
  return (
    <div className="app">
      <Sidebar
        work={work}
        selected={name}
        onSelect={setName}
        onCopy={(reference) => copy(reference, `Copied ${reference}`)}
      />
      {version ? (
        <main className={version.name === name ? undefined : "busy"}>
          <Stage version={version} transport={transport} />
          <Overview
            version={version}
            transport={transport}
            view={view}
            annotations={annotations}
            active={active}
            ready={!state.loading}
            onSeek={seek}
          />
          <Timeline
            version={version}
            transport={transport}
            view={view}
            annotations={annotations}
            active={active}
            loop={state.loop}
            draft={draft}
            onDraft={setDraft}
            onSave={(range, text) => {
              const made = makeAnnotation(version, range.lane, range, text);
              commit([...annotations, made]);
              setActive(made.id);
              setDraft(null);
            }}
            onSelect={setActive}
            onSeek={seek}
            onLoop={transport.setLoop}
            onVideoDuration={onVideoDuration}
          />
          <div className="dock">
            <AnimatePresence>
              {help && (
                <motion.dl
                  className="help"
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                >
                  {SHORTCUTS.map(([keys, what]) => (
                    <div key={what}>
                      <dt>
                        {keys.split(" ").map((key) => (
                          <kbd key={key}>{key}</kbd>
                        ))}
                      </dt>
                      <dd>{what}</dd>
                    </div>
                  ))}
                </motion.dl>
              )}
            </AnimatePresence>
            <motion.div
              className="transport"
              layout
              transition={{ type: "spring", stiffness: 500, damping: 40 }}
            >
              <button
                className="play"
                disabled={state.loading}
                onClick={() => {
                  if (!state.playing) follow(true);
                  transport.toggle();
                }}
                aria-label={state.playing ? "Pause" : "Play"}
              >
                <Icon name={state.playing ? "pause" : "play"} size={16} />
              </button>
              <Readout version={version} transport={transport} />
              {state.loading && <span className="status">Loading…</span>}
              {state.error && <span className="status error">{state.error}</span>}
              {version.stems.length > 0 && (
                <div className="group">
                  <small>Solo</small>
                  {version.stems.map((stem) => (
                    <button
                      key={stem.name}
                      className={state.solo.has(stem.name) ? "pill on" : "pill"}
                      onClick={() => void transport.toggleSolo(stem.name)}
                    >
                      {stem.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="group">
                {state.loop && (
                  <button className="pill on" onClick={() => transport.setLoop(null)} title="Stop looping">
                    <Icon name="loop" size={13} />
                    {version.tempo
                      ? `${barBeat(version, state.loop.start)}–${barBeat(version, state.loop.end)}`
                      : timeSpan(state.loop)}
                  </button>
                )}
                <button
                  className={view.follow ? "tool on" : "tool"}
                  onClick={() => follow(!view.follow)}
                  title="Follow the playhead (F)"
                >
                  <Icon name="follow" />
                </button>
                <button className="tool" onClick={() => view.zoom(1 / 0.7, transport.time)} title="Zoom out (−)">
                  <Icon name="minus" />
                </button>
                <button className="tool" onClick={() => view.zoom(0.7, transport.time)} title="Zoom in (+)">
                  <Icon name="plus" />
                </button>
                <button
                  className={help ? "tool on" : "tool"}
                  onClick={() => setHelp(!help)}
                  title="Keys and gestures"
                >
                  <Icon name="keys" />
                </button>
              </div>
            </motion.div>
          </div>
        </main>
      ) : (
        <main className="splash">
          {problem ||
            (work.versions.length ? (
              <Loader />
            ) : (
              "No versions yet. A version is a folder here with a mix in it; see tau --help."
            ))}
        </main>
      )}
      {version && (
        <Notes
          annotations={annotations}
          active={active}
          onSelect={select}
          onEdit={(id, text) => commit(annotations.map((a) => (a.id === id ? { ...a, text } : a)))}
          onDelete={(id) => commit(annotations.filter((a) => a.id !== id))}
          onCopy={() =>
            copy(toMarkdown(work.title, version.name, annotations), "Copied the feedback")
          }
        />
      )}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.message}
            className="toast"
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

/** Time, bar and section, written straight to the page every frame. */
function Readout({ version, transport }: { version: Version; transport: Transport }) {
  const time = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const section = useRef<HTMLSpanElement>(null);
  const shown = useRef(-1);
  useFrame(() => {
    const now = Math.floor(transport.time * 10);
    if (now === shown.current) return;
    shown.current = now;
    time.current!.textContent = clock(transport.time);
    bar.current!.textContent = barBeat(version, transport.time);
    section.current!.textContent = sectionAt(version, transport.time);
  });
  return (
    <div className="readout">
      <span ref={time} className="time" />
      <span className="of">{clock(version.duration, false)}</span>
      <i />
      <span ref={bar} className="barbeat" />
      <span ref={section} className="section" />
    </div>
  );
}
