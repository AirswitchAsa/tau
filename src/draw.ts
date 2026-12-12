import { firstFrom, LABEL_ROOM, noteBox, RULER_HEIGHT, type Lane } from "./lanes";
import { hueColor, P } from "./palette";
import type { Film } from "./film";
import { barSeconds, beatSeconds, clock } from "./time";
import { PEAK_RATE } from "./transport";
import type { Annotation, Range, Version } from "./types";
import type { View } from "./view";

export type Draft = Range & { lane: string };
export type Scene = {
  version: Version;
  lanes: Lane[];
  view: View;
  time: number;
  peaks: Float32Array;
  film: Film | null;
  annotations: Annotation[];
  active: string | null;
  draft: Draft | null;
  hover: number | null;
  loop: Range | null;
};
type Context = CanvasRenderingContext2D;

const FONT = '"Inter Variable", "Hiragino Sans", sans-serif';
const MONO = '"Geist Mono Variable", monospace';

const scale = (view: View, width: number) => (time: number) =>
  ((time - view.start) / view.span) * width;

/** A round number of seconds between ruler marks that keeps them apart. */
const secondsStep = (view: View, width: number) =>
  [1, 2, 5, 10, 30, 60].find((n) => (n / view.span) * width > 56) ?? 120;

function fill(context: Context, color: string, alpha = 1) {
  context.fillStyle = color;
  context.globalAlpha = alpha;
}

/** The largest amplitude of the mix between two times, 0 to 1. */
function level(peaks: Float32Array, from: number, to: number) {
  const bins = peaks.length / 2;
  const first = Math.max(0, Math.floor(from * PEAK_RATE));
  const last = Math.min(bins, Math.max(first + 1, Math.ceil(to * PEAK_RATE)));
  let peak = 0;
  for (let bin = first; bin < last; bin++)
    peak = Math.max(peak, -peaks[bin * 2]!, peaks[bin * 2 + 1]!);
  return peak;
}

function grid(context: Context, scene: Scene, width: number, height: number) {
  const { version, view } = scene;
  const x = scale(view, width);
  const bar = barSeconds(version);
  const beat = beatSeconds(version);
  if (!bar || !beat) {
    // No tempo, so no bars: a line every few seconds.
    const step = secondsStep(view, width);
    fill(context, P.line);
    for (let i = Math.floor(view.start / step); i * step < view.end; i++)
      context.fillRect(Math.round(x(i * step)), 0, 1, height);
    return;
  }
  if ((beat / view.span) * width > 14) {
    fill(context, P.faint);
    for (let i = Math.floor(view.start / beat); i * beat < view.end; i++)
      if (i % (version.meter?.[0] ?? 4)) context.fillRect(Math.round(x(i * beat)), 0, 1, height);
  }
  const starts = new Set(version.sections.map((section) => section.bar));
  // Fewer bar lines when they would crowd.
  const every = [1, 2, 4, 8, 16].find((n) => ((n * bar) / view.span) * width > 22) ?? 32;
  for (let i = Math.floor(view.start / bar); i * bar < view.end; i++) {
    if (i % every && !starts.has(i + 1)) continue;
    fill(context, starts.has(i + 1) ? P.strong : P.line);
    context.fillRect(Math.round(x(i * bar)), 0, 1, height);
  }
}

function wave(context: Context, scene: Scene, lane: Lane, width: number) {
  const { view, peaks } = scene;
  const top = lane.top + LABEL_ROOM;
  const half = (lane.height - LABEL_ROOM - 8) / 2;
  const second = view.span / width;
  fill(context, P.ink, 0.52);
  for (let px = 0; px < width; px++) {
    const amount = level(peaks, view.start + px * second, view.start + (px + 1) * second);
    const tall = Math.max(0.5, amount * half);
    context.fillRect(px, top + half - tall, 1, tall * 2);
  }
}

function lyrics(context: Context, scene: Scene, lane: Lane, width: number) {
  const x = scale(scene.view, width);
  const lines = lane.lines!;
  const color = hueColor(lane.hue!);
  const top = lane.top + LABEL_ROOM;
  const height = lane.height - LABEL_ROOM - 7;
  context.font = `500 12.5px ${FONT}`;
  context.textBaseline = "middle";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.start > scene.view.end) break;
    const left = x(line.start);
    const right = Math.max(left + 4, x(line.end));
    if (right < 0) continue;
    const sung = line.kind !== "spoken";
    context.beginPath();
    context.rect(left, top, right - left - 1, height);
    fill(context, color, sung ? 0.105 : 0.045);
    context.fill();
    if (scene.time > line.start && scene.time < line.end) {
      // The part already sung fills in, as in karaoke.
      context.save();
      context.clip();
      fill(context, color, 0.42);
      context.fillRect(left, top, x(scene.time) - left, height);
      context.restore();
    }
    if (!sung) {
      context.globalAlpha = 0.7;
      context.strokeStyle = color;
      context.lineWidth = 1;
      context.setLineDash([3, 3]);
      context.stroke();
      context.setLineDash([]);
    }
    const room = right - left - 10;
    if (room >= 12) {
      let text = line.text;
      if (context.measureText(text).width > room * 1.15) {
        const letters = Array.from(text);
        const length = Math.floor(room * letters.length / context.measureText(text).width);
        text = letters.slice(0, Math.max(1, length - 1)).join("") + (length > 1 ? "…" : "");
      }
      fill(context, P.ink, sung ? 1 : 0.78);
      context.fillText(text, left + 5, top + height / 2 + 0.5, room);
    }
  }
  context.globalAlpha = 1;
}

function notes(context: Context, scene: Scene, lane: Lane, width: number) {
  const x = scale(scene.view, width);
  const list = lane.notes!;
  const color = hueColor(lane.hue!);
  const from = firstFrom(list, scene.view.start - lane.longest!, (note) => note[0]);
  for (let i = from; i < list.length; i++) {
    const [start, seconds, pitch, velocity] = list[i]!;
    if (start > scene.view.end) break;
    const [y, height] = noteBox(lane, pitch);
    const sounding = start <= scene.time && scene.time < start + seconds;
    fill(context, sounding ? P.ink : color, sounding ? 1 : 0.4 + (velocity / 127) * 0.6);
    const left = x(start);
    const long = Math.max(2.5, x(start + seconds) - left - 1);
    context.beginPath();
    context.roundRect(left, y, long, height, Math.min(height, long) / 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

function film(context: Context, scene: Scene, lane: Lane, width: number) {
  const { film: sheet, view } = scene;
  const top = lane.top + LABEL_ROOM;
  const height = lane.height - LABEL_ROOM - 8;
  context.save();
  context.beginPath();
  context.rect(0, top, width, height);
  context.clip();
  fill(context, P.faint);
  context.fillRect(0, top, width, height);
  if (sheet?.done) {
    const x = scale(view, width);
    const natural = (height * sheet.width) / sheet.height;
    const slot = (sheet.seconds / view.span) * width;
    // One frame for every few slots, cropped to fill them, so the strip has no gaps.
    const step = Math.max(1, Math.round(natural / slot));
    const wide = step * slot;
    const crop = Math.min(1, wide / natural);
    const tall = Math.min(1, natural / wide);
    for (let i = Math.floor(view.start / sheet.seconds / step) * step; i < sheet.done; i += step) {
      const left = x(i * sheet.seconds);
      if (left > width) break;
      context.drawImage(
        sheet.canvas,
        (i % sheet.columns) * sheet.width + (sheet.width * (1 - crop)) / 2,
        Math.floor(i / sheet.columns) * sheet.height + (sheet.height * (1 - tall)) / 2,
        sheet.width * crop,
        sheet.height * tall,
        left,
        top,
        wide - 1,
        height,
      );
    }
  }
  context.restore();
}

function marks(context: Context, scene: Scene, lane: Lane, width: number) {
  const x = scale(scene.view, width);
  const top = lane.top + 3;
  const height = lane.height - 6;
  const draw = (range: Range, strong: boolean) => {
    const left = x(range.start);
    const right = x(range.end);
    if (right < -8 || left > width + 8) return;
    if (range.end > range.start) {
      context.beginPath();
      context.rect(left, top, right - left, height);
      fill(context, P.mark, strong ? 0.24 : 0.12);
      context.fill();
      context.globalAlpha = strong ? 1 : 0.7;
      context.strokeStyle = P.mark;
      context.lineWidth = strong ? 1.5 : 1;
      context.stroke();
    } else {
      fill(context, P.mark);
      context.fillRect(left - 0.75, top, 1.5, height);
      context.beginPath();
      context.arc(left, top + 4, strong ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };
  for (const annotation of scene.annotations)
    if (annotation.lane === lane.id) draw(annotation, annotation.id === scene.active);
  if (scene.draft?.lane === lane.id) draw(scene.draft, true);
}

export function drawLanes(context: Context, scene: Scene, width: number, height: number) {
  context.clearRect(0, 0, width, height);
  grid(context, scene, width, height);
  for (const lane of scene.lanes) {
    if (lane.kind === "mix") wave(context, scene, lane, width);
    else if (lane.kind === "video") film(context, scene, lane, width);
    else if (lane.kind === "lyrics") lyrics(context, scene, lane, width);
    else notes(context, scene, lane, width);
    marks(context, scene, lane, width);
    fill(context, P.line);
    context.fillRect(0, lane.top + lane.height - 1, width, 1);
  }
  const x = scale(scene.view, width);
  if (scene.hover !== null) {
    fill(context, P.ink, 0.18);
    context.fillRect(Math.round(x(scene.hover)), 0, 1, height);
  }
  fill(context, P.cursor);
  context.fillRect(x(scene.time) - 0.75, 0, 1.5, height);
}

function markStrip(
  context: Context,
  scene: Pick<Scene, "annotations" | "active" | "draft">,
  x: (time: number) => number,
  top: number,
) {
  const draw = (range: Range, selected: boolean) => {
    const left = x(range.start);
    fill(context, P.mark, selected ? 1 : 0.7);
    context.beginPath();
    const width = x(range.end) - left;
    const length = Math.max(selected ? 6 : 3, width);
    context.roundRect(left - (length - width) / 2, top, length, 3, 1.5);
    context.fill();
  };
  for (const mark of scene.annotations) draw(mark, mark.id === scene.active);
  if (scene.draft) draw(scene.draft, true);
}

export function drawRuler(context: Context, scene: Scene, width: number) {
  const { version, view } = scene;
  const height = RULER_HEIGHT;
  const x = scale(view, width);
  const bar = barSeconds(version);
  context.clearRect(0, 0, width, height);
  context.textBaseline = "middle";
  if (scene.loop) {
    fill(context, P.ink, 0.1);
    context.beginPath();
    context.rect(x(scene.loop.start), 4, x(scene.loop.end) - x(scene.loop.start), height - 8);
    context.fill();
  }
  const every = bar ? ([1, 2, 4, 8, 16].find((n) => ((n * bar) / view.span) * width > 36) ?? 32) : 1;
  const step = bar ? bar * every : secondsStep(view, width);
  context.font = `10.5px ${MONO}`;
  for (let i = Math.floor(view.start / step); i * step < view.end; i++) {
    const left = Math.round(x(i * step));
    fill(context, P.line);
    context.fillRect(left, height - 8, 1, 8);
    fill(context, P.muted);
    context.fillText(bar ? String(i * every + 1) : clock(i * step, false), left + 5, height - 11);
  }
  context.font = `600 11.5px ${FONT}`;
  (bar ? version.sections : []).forEach((section, index) => {
    if (!bar) return;
    const start = (section.bar - 1) * bar;
    const next = version.sections[index + 1];
    const end = next ? (next.bar - 1) * bar : version.duration;
    if (end < view.start || start > view.end) return;
    // The name stays in sight while any of its section is.
    const label = Math.max(x(start), 0) + 5;
    if (label + context.measureText(section.name).width < x(end) - 6) {
      const current = start <= scene.time && scene.time < end;
      fill(context, current ? P.ink : P.muted);
      context.fillText(section.name, label, 14);
    }
  });
  markStrip(context, scene, x, height - 3);
  const head = x(scene.time);
  fill(context, P.cursor);
  context.fillRect(head - 0.75, height - 14, 1.5, 14);
  context.beginPath();
  context.arc(head, height - 14, 4, 0, Math.PI * 2);
  context.fill();
}

const BAR = 1.35;
const GAP = 1.5;

/** The whole song at once, as bars: what was heard, the annotations, the window in view. */
export function drawOverview(
  context: Context,
  scene: Pick<Scene, "version" | "view" | "time" | "annotations" | "active" | "draft" | "peaks">,
  width: number,
  height: number,
) {
  const { version, view } = scene;
  const x = (time: number) => (time / version.duration) * width;
  context.clearRect(0, 0, width, height);
  if (view.span < version.duration - 0.01) {
    fill(context, P.ink, 0.07);
    context.beginPath();
    context.rect(x(view.start), 0, Math.max(6, x(view.span)), height);
    context.fill();
  }
  const middle = height / 2 + 1;
  const half = height / 2 - 7;
  const second = version.duration / width;
  const head = x(scene.time);
  for (let px = 0; px + BAR <= width; px += BAR + GAP) {
    const tall = Math.max(1, level(scene.peaks, px * second, (px + BAR + GAP) * second) * half);
    fill(context, px < head ? P.ink : P.muted, px < head ? 0.95 : 0.55);
    context.beginPath();
    context.rect(px, middle - tall, BAR, tall * 2);
    context.fill();
  }
  markStrip(context, scene, x, 0);
  context.globalAlpha = 1;
}
