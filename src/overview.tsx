import { useRef, type PointerEvent } from "react";
import { useCanvas } from "./canvas";
import { drawOverview, type Draft } from "./draw";
import { P } from "./palette";
import { useFrame } from "./frame";
import { barSeconds, clock } from "./time";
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
  draft,
  ready,
  onSeek,
}: {
  version: Version;
  transport: Transport;
  view: View;
  annotations: Annotation[];
  active: string | null;
  draft: Draft | null;
  ready: boolean;
  onSeek: (seconds: number) => void;
}) {
  const bar = barSeconds(version);
  const sections = useRef<HTMLDivElement>(null);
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
    if (bar && sections.current) {
      const current = version.sections.findLastIndex((s) => (s.bar - 1) * bar <= time);
      const buttons = sections.current.children;
      if (!buttons[current]?.hasAttribute("aria-current")) {
        sections.current.querySelector("[aria-current]")?.removeAttribute("aria-current");
        buttons[current]?.setAttribute("aria-current", "true");
      }
    }
    drawOverview(
      context,
      { version, view, time, annotations, active, draft, peaks: transport.peaks },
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
    press.current = {
      x: event.clientX,
      grip: inside ? time - view.start : view.span / 2,
      moved: false,
    };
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
    <div className="overview-wrap">
      {bar && version.sections.length > 1 && (
        <div className="sections" ref={sections}>
          {version.sections.map((section, index) => {
            const start = (section.bar - 1) * bar;
            const next = version.sections[index + 1];
            const end = next ? (next.bar - 1) * bar : version.duration;
            return (
              <button
                key={index}
                aria-label={section.name}
                className={((end - start) * size.width) / version.duration < 25 ? "brief" : ""}
                onClick={() => onSeek(start)}
                title={`${section.name} · ${clock(start, false)}`}
                style={{
                  left: `${(100 * start) / version.duration}%`,
                  width: `${(100 * (end - start)) / version.duration}%`,
                }}
              >
                <span>{section.name}</span>
              </button>
            );
          })}
        </div>
      )}
      <canvas
        ref={ref}
        className="overview"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          press.current = null;
        }}
      />
    </div>
  );
}
