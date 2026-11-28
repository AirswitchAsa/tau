import type { Score } from "./midi";
import { clock } from "./time";
import type { Described, Version } from "./types";

/** Seconds a note or a lyric may run past the end of the mix. */
const END_TOLERANCE = 0.05;
/** Seconds the video or a stem may differ in length from the mix. */
export const LENGTH_TOLERANCE = 0.5;

/** Join what the server described with the score and the mix's length, and say where they disagree. */
export function toVersion(described: Described, score: Score | null, duration: number): Version {
  const { score: _file, annotations: _marks, ...rest } = described;
  const parts = score?.parts ?? [];
  const warnings: string[] = [];
  if (score?.changes)
    warnings.push("score.mid changes tempo or meter; bars count from the first only.");
  const ends = (name: string, end: number) => {
    if (end > duration + END_TOLERANCE)
      warnings.push(`${name} runs to ${clock(end)}, past the mix's end at ${clock(duration)}.`);
  };
  ends("score.mid", Math.max(0, ...parts.flatMap((p) => p.notes.map((n) => n[0] + n[1]))));
  ends("lyrics.json", Math.max(0, ...described.lyrics.map((line) => line.end)));
  return {
    ...rest,
    tempo: described.tempo ?? score?.tempo ?? null,
    meter: described.meter ?? score?.meter ?? null,
    duration,
    parts,
    warnings,
  };
}

export const videoWarning = (video: number, mix: number) =>
  Math.abs(video - mix) > LENGTH_TOLERANCE
    ? `video.mp4 lasts ${clock(video)}, the mix ${clock(mix)}.`
    : null;
