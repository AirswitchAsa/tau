---
name: tau
description: Prepare a version of a piece of music for a person to review in τ (tau), and read the feedback they marked on it. Use after you make or change music, lyrics, vocals or a video that a person must hear, or when they name a version such as "radio/v02" or say they left feedback.
---

# τ

τ is how a person tells you what to change in music you made. They play a
version in the browser and mark ranges on it: on the whole song, the video, one
voice's words, or one MIDI part. Each mark is saved to a file you read.

1. Put the version in a folder: `works/<piece>/v02/` with `mix.wav` and,
   optionally, stems, `score.mid`, `lyrics.json`, `video.mp4` and `version.json`.
2. Tell the person the version's name and what changed. They run
   `npx tau-music-console works/<piece>`. Wait for them.
3. Read `works/<piece>/v02/annotations.json`. Act on every mark, or say why not.
4. Make `v03`. Never change a version the person has seen.

Run `npx tau-music-console --help` for the exact layout and fields before you
make a version or read feedback.
