import { barRange, clock, sectionAt } from "./time";
import type { Annotation, Range, Version } from "./types";

const NOTES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
export const pitchName = (pitch: number) => `${NOTES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

export function laneLabel(lane: string): string {
  const [kind, name] = lane.split(":");
  if (kind === "mix") return "whole song";
  if (kind === "video") return "video";
  return `${kind === "score" ? "part" : "lyrics"} · ${name}`;
}

const overlaps = (range: Range, start: number, end: number) =>
  range.start === range.end
    ? start <= range.start && range.start < end
    : start < range.end && end > range.start;

// Longer lists of notes say less than their count and compass.
const LISTED_NOTES = 12;

/** What lies under a range, in words an agent can find in the score. */
export function contextItems(version: Version, lane: string, range: Range) {
  const [kind, name] = lane.split(":");
  const first = sectionAt(version, range.start);
  const last = sectionAt(version, Math.max(range.start, range.end - 0.002));
  const section = first === last ? first : `${first}–${last}`;
  let pitches = "";
  if (kind === "score") {
    const part = version.parts.find((p) => p.name === name);
    const notes = (part?.notes ?? []).filter((n) => overlaps(range, n[0], n[0] + n[1]));
    if (notes.length && !part?.drums) {
      const keys = notes.map((n) => n[2]);
      pitches =
        keys.length <= LISTED_NOTES
          ? keys.map(pitchName).join(" ")
          : `${keys.length} notes, ${pitchName(Math.min(...keys))}–${pitchName(Math.max(...keys))}`;
    } else pitches = `${notes.length} ${part?.drums ? "hit" : "note"}${notes.length === 1 ? "" : "s"}`;
  }
  const whole = kind === "mix" || kind === "video";
  const lines = version.lyrics.filter(
    (line) => overlaps(range, line.start, line.end) && (whole || line.voice === name),
  );
  return { section, pitches, lines };
}

export function contextFor(version: Version, lane: string, range: Range): string {
  const { section, pitches, lines } = contextItems(version, lane, range);
  const words = lines.map((line) =>
    lane === "mix" || lane === "video" ? `${line.voice}: ${line.text}` : line.text,
  );
  return [section, pitches, ...words].filter(Boolean).join(" / ");
}

export function makeAnnotation(version: Version, lane: string, range: Range, text: string): Annotation {
  return {
    id: crypto.randomUUID().slice(0, 8),
    lane,
    start: range.start,
    end: range.end,
    bars: barRange(version, range.start, range.end),
    text: text.trim(),
    context: contextFor(version, lane, range),
  };
}

export const timeSpan = (a: Range) =>
  a.start === a.end ? clock(a.start) : `${clock(a.start)}–${clock(a.end)}`;

/** The version's feedback as Markdown, to paste to an agent. */
export function toMarkdown(work: string, version: string, annotations: Annotation[]) {
  const items = annotations.map(
    (a, index) =>
      `${index + 1}. **${laneLabel(a.lane)}**, ${a.bars ? `bars ${a.bars} (${timeSpan(a)})` : timeSpan(a)}` +
      (a.context ? `: ${a.context}` : "") +
      `\n   ${a.text.replaceAll("\n", "\n   ")}`,
  );
  return `# Feedback on ${work}/${version}\n\n${items.join("\n") || "No annotations."}\n`;
}
