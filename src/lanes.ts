import type { Line, Note, Version } from "./types";

export type Lane = {
  id: string;
  /** Which file the lane shows; lane ids are the kind, with the voice or part after a colon. */
  kind: "mix" | "video" | "lyrics" | "score";
  name: string;
  top: number;
  height: number;
  /** Lyric and part lanes have a hue; the mix and the video are neutral. */
  hue: number | null;
  notes?: Note[];
  low?: number;
  high?: number;
  /** The longest note, so a search by start time does not miss a held one. */
  longest?: number;
  lines?: Line[];
};

export const RULER_HEIGHT = 42;
const HEIGHTS = { mix: 62, video: 64, lyrics: 43, score: 53 };
const EXPANDED = 176;
const VOICE_HUES = [22, 227, 320, 150];
export const voiceHue = (index: number) => VOICE_HUES[index % VOICE_HUES.length]!;
// Keep overlapping parts together and fill spare space with the next entrance.
export function linesAt(lyrics: Line[], time: number) {
  const lines: Line[] = [];
  for (const line of lyrics) {
    if (line.end <= time) continue;
    if (lines.length >= 2 && line.start > time) break;
    lines.push(line);
  }
  return lines;
}

export const LABEL_ROOM = 10;

export function buildLanes(version: Version, expanded: ReadonlySet<string>): Lane[] {
  const lanes: Omit<Lane, "top">[] = [
    { id: "mix", kind: "mix", name: "Song", height: HEIGHTS.mix, hue: null },
  ];
  if (version.video)
    lanes.push({ id: "video", kind: "video", name: "Video", height: HEIGHTS.video, hue: null });
  const voices = [...new Set(version.lyrics.map((line) => line.voice))];
  voices.forEach((voice, index) =>
    lanes.push({
      id: `lyrics:${voice}`,
      kind: "lyrics",
      name: `${voice} · words`,
      height: HEIGHTS.lyrics,
      hue: voiceHue(index),
      lines: version.lyrics
        .filter((line) => line.voice === voice)
        .sort((a, b) => a.start - b.start),
    }),
  );
  version.parts.forEach((part, index) => {
    const pitches = part.notes.map((note) => note[2]);
    const id = `score:${part.name}`;
    lanes.push({
      id,
      kind: "score",
      name: part.name,
      height: expanded.has(id) ? EXPANDED : HEIGHTS.score,
      // The golden angle keeps any number of parts apart.
      hue: voices.includes(part.name) ? voiceHue(voices.indexOf(part.name)) : (160 + index * 137.508) % 360,
      notes: part.notes,
      low: Math.min(...pitches),
      high: Math.max(...pitches),
      longest: Math.max(...part.notes.map((note) => note[1])),
    });
  });
  let top = 0;
  return lanes.map((lane) => {
    const placed = { ...lane, top };
    top += lane.height;
    return placed;
  });
}

/** Index of the first item whose start is not before `time`. */
export function firstFrom<T>(items: T[], time: number, start: (item: T) => number) {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (start(items[middle]!) < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Where a note sits in its lane: y of its top edge, and its height. */
export function noteBox(lane: Lane, pitch: number): [number, number] {
  const rows = lane.high! - lane.low! + 1;
  const inner = lane.height - LABEL_ROOM - 8;
  const row = inner / rows;
  const height = Math.max(2.5, Math.min(row - 0.5, 7));
  return [lane.top + LABEL_ROOM + (lane.high! - pitch) * row + (row - height) / 2, height];
}
