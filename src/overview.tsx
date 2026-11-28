import { useRef, type PointerEvent } from "react";
import { useCanvas } from "./canvas";
import { drawOverview } from "./draw";
import { P } from "./palette";
import { useFrame } from "./frame";
import type { Transport } from "./transport";
import type { Annotation, Version } from "./types";
import type { View } from "./view";

const DRAG_PIXELS = 3;

/** The master progress bar: the whole song, the annotations on it, and the window in view. */
export function Overview({
  version,
  transport,
  view,
  annotations,
  active,
  ready,
  onSeek,
}: {
  version: Version;
  transport: Transport;
  view: View;
  annotations: Annotation[];
  active: string | null;
  ready: boolean;
  onSeek: (seconds: number) => void;
}) {
  const [ref, size] = useCanvas();
  const drawn = useRef("");
  const stamp = useRef(0);
  stamp.current++;
  useFrame(() => {
    const context = ref.current?.getContext("2d");
    if (!context || !size.width) return;
    const time = transport.time;
    const key = [time, view.start, view.span, stamp.current, P.version, ready].join();
    if (key === drawn.current) return;
    drawn.current = key;
    drawOverview(
      context,
      { version, view, time, annotations, active, peaks: transport.peaks },
      size.width,
      size.height,
    );
  });
  // Dragging slides the window in view and leaves the playhead alone; a click moves the playhead.
  const press = useRef<{ x: number; grip: number; moved: boolean } | null>(null);
  const timeAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return ((event.clientX - box.left) / box.width) * version.duration;
  };
  const down = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const time = timeAt(event);
    const inside = time >= view.start && time <= view.end;
    press.current = { x: event.clientX, grip: inside ? time - view.start : view.span / 2, moved: false };
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = press.current;
    if (!from || (!from.moved && Math.abs(event.clientX - from.x) < DRAG_PIXELS)) return;
    from.moved = true;
    view.moveTo(timeAt(event) - from.grip);
  };
  const up = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = press.current;
    press.current = null;
    if (from && !from.moved) onSeek(timeAt(event));
  };
  return (
    <canvas
      ref={ref}
      className="overview"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
    />
  );
}
