#!/usr/bin/env node
// @ts-check
import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { serve } from "./server.js";

const HELP = `τ  a console for AI-generated music

  tau WORK      open a work folder in the browser, to listen and annotate
  tau --help    show this

A listener plays a version of a piece and marks what should change. Whoever
makes the music, usually an agent, prepares the folder and reads the marks.
τ does not care which tools made the files.

WORK is a folder; its name is the title. Each folder in it that holds a mix is
a version; the highest name is the newest, so name them v01, v02, ...

  WORK/v02/
    mix.wav            required
    stems/NAME.wav     any number; heard alone with Solo
    score.mid          one named track for each part
    lyrics.json
    video.mp4
    version.json
    annotations.json   written by τ; never write it

The mix is the clock. Every time in every other file is seconds on the mix,
from 0: a note at 12.0 s in score.mid sounds at 12.0 s in the mix. τ warns
when a file runs past the mix or differs from it in length; it cannot tell
when one is merely out of step. Audio is wav, flac, mp3, m4a or ogg.

score.mid gives the tempo and the meter, from which τ counts bars. Use one
tempo and one meter. Each track is a lane, named by its track name.

lyrics.json is a list of lines. Each voice is a lane. A line is sung unless
it says "kind": "spoken".

  [{ "voice": "human", "start": 12.0, "end": 14.3, "text": "..." },
   { "voice": "angel", "start": 36.2, "end": 38.5, "text": "...", "kind": "spoken" }]

version.json is optional, and so is each key. Without score.mid, tempo (BPM)
and meter give the bars; without either there are none, only seconds.

  { "note": "What changed in this version.",
    "sections": [{ "name": "A1", "bar": 5 }, { "name": "Chorus", "bar": 21 }],
    "tempo": 100, "meter": [4, 4] }

annotations.json is the listener's feedback, a list saved at every change:

  [{ "id": "0b002751", "lane": "score:piano", "start": 30.0, "end": 35.7,
     "bars": "13.3–15.4", "text": "piano too busy here",
     "context": "B1 / 21 notes, B♭4–A♭5" }]

  lane      the file the mark is on: mix (the whole song), video,
            lyrics:VOICE or score:PART
  start     seconds on the mix; end equals start for a marker at one moment
  bars      bar.beat, from 1; empty when the version has no tempo
  text      what the listener wants
  context   what lay under the range: the section, the words, the notes

Do not change a version the listener has seen: its marks belong to what they
heard. Make the next version. An open page finds it by itself.

Only this machine can reach the page.
`;

const [work] = process.argv.slice(2);
if (!work || work.startsWith("-")) {
  console.log(HELP);
  process.exit(work === "--help" || work === "-h" ? 0 : 1);
}
if (!(await stat(work).catch(() => null))?.isDirectory()) {
  console.error(`${work} is not a folder. See tau --help.`);
  process.exit(1);
}
const { url } = await serve(work);
console.log(`τ on ${work} at ${url}  (Ctrl-C stops it)`);
const opener = { darwin: "open", win32: "explorer" }[/** @type {string} */ (process.platform)] ?? "xdg-open";
spawn(opener, [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
