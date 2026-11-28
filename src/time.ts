import type { Version } from "./types";

type Meter = Pick<Version, "tempo" | "meter">;

/** Seconds in a beat, or null for a version with no tempo: then there are no bars. */
export const beatSeconds = (v: Meter) =>
  v.tempo && v.meter ? (60 / v.tempo) * (4 / v.meter[1]) : null;
export const barSeconds = (v: Meter) => {
  const beat = beatSeconds(v);
  return beat && v.meter ? beat * v.meter[0] : null;
};
export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

// A time this close under a beat counts as that beat: renders round to milliseconds.
const EPSILON = 1e-3;

/** Bar and beat from 1, such as "13.2"; empty without a tempo. */
export function barBeat(v: Meter, seconds: number): string {
  const beat = beatSeconds(v);
  if (!beat || !v.meter) return "";
  const beats = Math.floor(seconds / beat + EPSILON);
  return `${Math.floor(beats / v.meter[0]) + 1}.${(beats % v.meter[0]) + 1}`;
}

export function barRange(v: Meter, start: number, end: number): string {
  const from = barBeat(v, start);
  // The range ends just before `end`, so a range of bar 13 does not name bar 14.
  const to = barBeat(v, Math.max(start, end - 2 * EPSILON));
  return from === to ? from : `${from}–${to}`;
}

/** Minutes, seconds and tenths, such as "1:07.4". */
export function clock(seconds: number, tenths = true): string {
  const total = Math.max(0, tenths ? Math.floor(seconds * 10) / 10 : Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${tenths ? rest.toFixed(1).padStart(4, "0") : String(rest).padStart(2, "0")}`;
}

export function sectionAt(v: Pick<Version, "sections" | "tempo" | "meter">, seconds: number) {
  const length = barSeconds(v);
  if (!length) return "";
  const bar = Math.floor(seconds / length + EPSILON) + 1;
  let found = "";
  for (const section of v.sections) if (section.bar <= bar) found = section.name;
  return found;
}
