import assert from "node:assert/strict";
import { test } from "node:test";
import { contextFor, toMarkdown } from "../src/annotations.ts";
import { barBeat, barRange, clock, sectionAt } from "../src/time.ts";
import { parseMidi } from "../src/midi.ts";
import type { Described, Version } from "../src/types.ts";
import { videoWarning, toVersion } from "../src/version.ts";

const version = {
  tempo: 100,
  meter: [4, 4],
  sections: [
    { name: "Intro", bar: 1 },
    { name: "A", bar: 5 },
  ],
  parts: [
    { name: "bass", drums: false, notes: [[9.6, 0.6, 36, 90], [10.2, 0.6, 43, 90]] },
    { name: "drums", drums: true, notes: [[9.6, 0.1, 36, 100]] },
  ],
  lyrics: [
    { voice: "human", start: 9.6, end: 11.9, text: "透明な電波の" },
    { voice: "angel", start: 10, end: 11, text: "うん", kind: "spoken" },
  ],
} as unknown as Version;

test("bars and beats count from one, and a rendered time just under a beat is that beat", () => {
  assert.equal(barBeat(version, 0), "1.1");
  assert.equal(barBeat(version, 2.3999), "2.1");
  assert.equal(barBeat(version, 29.1), "13.1");
  assert.equal(barBeat({ tempo: 120, meter: [6, 8] }, 1.5), "2.1");
  assert.equal(barBeat({ tempo: null, meter: null }, 1.5), "");
});

test("a range that ends on a bar line does not name the next bar", () => {
  assert.equal(barRange(version, 9.6, 12), "5.1–5.4");
  assert.equal(barRange(version, 9.6, 9.6), "5.1");
});

test("the clock shows tenths without rounding up into the next second", () => {
  assert.equal(clock(67.46), "1:07.4");
  assert.equal(clock(59.99), "0:59.9");
  assert.equal(clock(215, false), "3:35");
});

test("the section is the last one that has started", () => {
  assert.equal(sectionAt(version, 9.5), "Intro");
  assert.equal(sectionAt(version, 9.6), "A");
});

test("context names what is under the range, in the lane's own terms", () => {
  const range = { start: 9.6, end: 10.8 };
  assert.equal(contextFor(version, "score:bass", range), "A / C2 G2");
  assert.equal(contextFor(version, "score:drums", range), "A / 1 hit");
  assert.equal(contextFor(version, "lyrics:human", range), "A / 透明な電波の");
  assert.equal(contextFor(version, "video", range), "A / human: 透明な電波の / angel: うん");
  assert.equal(contextFor(version, "mix", { start: 9.7, end: 9.7 }), "A / human: 透明な電波の");
});

test("feedback copies as a numbered Markdown list an agent can act on", () => {
  const text = toMarkdown("radio", "v01", [
    {
      id: "a", lane: "lyrics:human", start: 9.6, end: 11.9, bars: "5.1–5.4",
      text: "rephrase", context: "A / 透明な電波の",
    },
  ]);
  assert.equal(
    text,
    "# Feedback on radio/v01\n\n1. **lyrics · human**, bars 5.1–5.4 (0:09.6–0:11.9): A / 透明な電波の\n   rephrase\n",
  );
});

/** A MIDI file at 120 BPM in 3/4: a named track with two notes, the second by running status. */
function midi(extra: number[] = []) {
  const chunk = (kind: string, body: number[]) => [
    ...[...kind].map((c) => c.charCodeAt(0)),
    0, 0, body.length >> 8, body.length & 0xff,
    ...body,
  ];
  const tempoTrack = [
    0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
    0, 0xff, 0x58, 4, 3, 2, 24, 8,
    ...extra,
    0, 0xff, 0x2f, 0,
  ];
  const bass = [
    0, 0xff, 0x03, 4, ...[..."bass"].map((c) => c.charCodeAt(0)),
    0, 0x90, 40, 90,
    0x83, 0x60, 0x80, 40, 0,
    0, 0x90, 43, 80,
    0x83, 0x60, 43, 0,
    0, 0xff, 0x2f, 0,
  ];
  return new Uint8Array([
    ...chunk("MThd", [0, 1, 0, 2, 0x01, 0xe0]),
    ...chunk("MTrk", tempoTrack),
    ...chunk("MTrk", bass),
  ]).buffer;
}

test("a MIDI file gives the tempo, the meter and each named track's notes in seconds", () => {
  const score = parseMidi(midi());
  assert.deepEqual([score.tempo, score.meter, score.changes], [120, [3, 4], false]);
  assert.deepEqual(score.parts, [
    { name: "bass", drums: false, notes: [[0, 0.5, 40, 90], [0.5, 0.5, 43, 80]] },
  ]);
  assert.equal(parseMidi(midi([0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40])).changes, true);
});

const described: Described = {
  name: "v01", note: "", sections: [], tempo: null, meter: null, mix: "mix.wav", stems: [],
  score: "score.mid", video: null, annotations: [],
  lyrics: [{ voice: "a", start: 0, end: 3, text: "ら" }],
};

test("a version takes tempo and meter from the score unless version.json gives them", () => {
  const score = parseMidi(midi());
  assert.deepEqual(toVersion(described, score, 5).tempo, 120);
  assert.deepEqual(toVersion({ ...described, tempo: 90, meter: [4, 4] }, score, 5).meter, [4, 4]);
  assert.equal(toVersion(described, null, 5).tempo, null);
});

test("a version says which files run past the mix or differ from it in length", () => {
  const score = parseMidi(midi());
  assert.deepEqual(toVersion(described, score, 5).warnings, []);
  assert.deepEqual(toVersion(described, score, 0.8).warnings, [
    "score.mid runs to 0:01.0, past the mix's end at 0:00.8.",
    "lyrics.json runs to 0:03.0, past the mix's end at 0:00.8.",
  ]);
  assert.equal(videoWarning(10.4, 10), null);
  assert.equal(videoWarning(8, 10), "video.mp4 lasts 0:08.0, the mix 0:10.0.");
});
