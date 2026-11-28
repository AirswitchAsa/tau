export type Note = [start: number, seconds: number, pitch: number, velocity: number];
export type Part = { name: string; drums: boolean; notes: Note[] };
export type Line = {
  voice: string;
  start: number;
  end: number;
  text: string;
  /** Lines are sung unless they say otherwise. */
  kind?: "spoken";
};
export type Annotation = {
  id: string;
  /** The file the mark is on: "mix", "video", "lyrics:<voice>" or "score:<part>". */
  lane: string;
  start: number;
  end: number;
  bars: string;
  text: string;
  context: string;
};
export type Section = { name: string; bar: number };
/** A version as the server describes it, before its media are read. */
export type Described = {
  name: string;
  note: string;
  sections: Section[];
  tempo: number | null;
  meter: [number, number] | null;
  mix: string;
  stems: { name: string; file: string }[];
  score: string | null;
  video: string | null;
  lyrics: Line[];
  annotations: Annotation[];
};
/** A version ready to show: its length is the mix's, its parts come from the score. */
export type Version = Omit<Described, "score" | "annotations"> & {
  duration: number;
  parts: Part[];
  /** Ways the files disagree with the mix. */
  warnings: string[];
};
export type VersionSummary = { name: string; created: string; annotations: number };
export type Work = { title: string; versions: VersionSummary[] };
export type Range = { start: number; end: number };
