import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useCanvas } from "./canvas";
import { drawLanes, drawRuler, type Draft, type Scene } from "./draw";
import type { Film } from "./film";
import { useFrame } from "./frame";
import { buildLanes, firstFrom, noteBox, RULER_HEIGHT, type Lane } from "./lanes";
import { P } from "./palette";
import { beatSeconds, clamp } from "./time";
import type { Transport } from "./transport";
import type { Annotation, Range, Version } from "./types";
import type { View } from "./view";

const DRAG_PIXELS = 4;
export function Timeline({
  version,
  transport,
  view,
  annotations,
  active,
  draft,
  onDraft,
  onSelect,
  onSeek,
  film,
}: {
  version: Version;
  transport: Transport;
  view: View;
  annotations: Annotation[];
  active: string | null;
  draft: Draft | null;
  onDraft: (draft: Draft) => void;
  onSelect: (id: string) => void;
  onSeek: (seconds: number) => void;
  film: Film | null;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const lanes = useMemo(() => buildLanes(version, expanded), [version, expanded]);
  const total = lanes.at(-1)!.top + lanes.at(-1)!.height;
  const [rulerRef, rulerSize] = useCanvas();
  const [lanesRef, lanesSize] = useCanvas();
  const hover = useRef<number | null>(null);
  const dragging = useRef<Draft | null>(null);
  const press = useRef<{ x: number; time: number; lane: Lane } | null>(null);
  const drawn = useRef("");
  const stamp = useRef(0);

  // Anything React changed needs a redraw; the frame loop sees the new stamp.
  stamp.current++;

  useFrame(() => {
    const context = lanesRef.current?.getContext("2d");
    const ruler = rulerRef.current?.getContext("2d");
    if (!context || !ruler || !lanesSize.width) return;
    const time = transport.time;
    const key = [
      view.start,
      view.span,
      time,
      hover.current,
      stamp.current,
      dragging.current?.start,
      dragging.current?.end,
      transport.peaks.length,
      P.version,
      film?.done,
    ].join();
    if (key === drawn.current) return;
    drawn.current = key;
    const scene: Scene = {
      version,
      lanes,
      view,
      time,
      film,
      annotations,
      active,
      loop: transport.loop,
      peaks: transport.peaks,
      draft: dragging.current ?? (draft && !("id" in draft) ? draft : null),
      hover: hover.current,
    };
    drawLanes(context, scene, lanesSize.width, lanesSize.height);
    drawRuler(ruler, scene, rulerSize.width);
  });

  const timeAt = (event: { clientX: number }, element: Element) => {
    const box = element.getBoundingClientRect();
    return clamp(
      view.start + ((event.clientX - box.left) / box.width) * view.span,
      0,
      version.duration,
    );
  };
  const snap = (time: number, free: boolean) => {
    if (free) return time;
    const step = (beatSeconds(version) ?? 0.4) / 4;
    return Math.round(time / step) * step;
  };
  const laneAt = (event: PointerEvent) => {
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
    return lanes.find((lane) => y < lane.top + lane.height) ?? lanes.at(-1)!;
  };

  /** What a click lands on: an annotation, a lyric line or a note. */
  const itemAt = (event: PointerEvent, lane: Lane, time: number): Annotation | Range | null => {
    const tolerance = (5 / lanesSize.width) * view.span;
    const hit = annotations.find(
      (a) => a.lane === lane.id && time >= a.start - tolerance && time <= a.end + tolerance,
    );
    if (hit) return hit;
    if (lane.kind === "lyrics") {
      const line = lane.lines!.find((l) => time >= l.start && time <= l.end);
      return line ? { start: line.start, end: line.end } : null;
    }
    if (lane.kind !== "score") return null;
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
    const list = lane.notes!;
    let best: Range | null = null;
    let distance = 5;
    for (let i = firstFrom(list, time - lane.longest!, (n) => n[0]); i < list.length; i++) {
      const [start, seconds, pitch] = list[i]!;
      if (start > time + tolerance) break;
      if (start + seconds < time - tolerance) continue;
      const [top, height] = noteBox(lane, pitch);
      const away = Math.abs(y - (top + height / 2));
      if (away < distance) [best, distance] = [{ start, end: start + seconds }, away];
    }
    return best;
  };

  const down = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { x: event.clientX, time: timeAt(event, event.currentTarget), lane: laneAt(event) };
    view.held = true;
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const time = timeAt(event, event.currentTarget);
    hover.current = time;
    const from = press.current;
    if (draft || !from || (!dragging.current && Math.abs(event.clientX - from.x) < DRAG_PIXELS)) return;
    const a = snap(from.time, event.altKey);
    const b = snap(time, event.altKey);
    dragging.current = { lane: from.lane.id, start: Math.min(a, b), end: Math.max(a, b) };
  };
  const up = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = press.current;
    press.current = null;
    if (!from) return;
    const dragged = dragging.current;
    dragging.current = null;
    if (dragged && dragged.end > dragged.start) return onDraft(dragged);
    if (draft) return onSeek(from.time);
    const item = itemAt(event, from.lane, from.time);
    if (item && "id" in item) onSelect(item.id);
    else if (item) return onDraft({ lane: from.lane.id, ...item });
    else onSeek(from.time);
    view.held = false;
  };

  const scrub = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    // While playing, every seek restarts the sound: seek once, on release.
    if (event.type === "pointermove" && transport.getState().playing) return;
    onSeek(timeAt(event, event.currentTarget));
  };

  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = wrap.current!;
    const wheel = (event: WheelEvent) => {
      const canvas = lanesRef.current!;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        view.zoom(Math.exp(event.deltaY * 0.01), timeAt(event, canvas));
      } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) {
        event.preventDefault();
        const delta = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
        view.pan((delta / canvas.getBoundingClientRect().width) * view.span);
      }
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  });

  return (
    <div className="timeline" ref={wrap}>
      <div className="ruler-wrap">
        <small>{version.tempo && version.meter ? "Bars" : "Time"}</small>
        <canvas
          ref={rulerRef}
          className="ruler"
          style={{ height: RULER_HEIGHT }}
          onPointerDown={scrub}
          onPointerMove={scrub}
          onPointerUp={scrub}
        />
      </div>
      <div className="lanes-wrap" style={{ height: total }}>
        <canvas
          ref={lanesRef}
          className="lanes"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            press.current = null;
            dragging.current = null;
            view.held = !!draft;
          }}
          onPointerLeave={() => (hover.current = null)}
        />
        {lanes.map((lane) => (
          <button
            key={lane.id}
            className="lane-name"
            style={{ top: lane.top, height: lane.height }}
            disabled={lane.kind !== "score"}
            title={lane.kind === "score" ? "Show this part larger or smaller" : undefined}
            onClick={() =>
              setExpanded((before) => {
                const next = new Set(before);
                if (!next.delete(lane.id)) next.add(lane.id);
                return next;
              })
            }
          >
            {lane.hue !== null && <i style={{ "--hue": lane.hue } as React.CSSProperties} />}
            {lane.name}
          </button>
        ))}
      </div>
    </div>
  );
}
