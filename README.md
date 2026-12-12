# τ

A console for AI-generated music (AIGM). An agent makes a version of a piece; you
listen to it in the browser and mark what should change; the agent reads the
marks and makes the next version.

An example of music I made with tau is [radio](https://www.youtube.com/watch?v=S8NMKgHMv-8).

```sh
npx tau-music-console works/radio
```

![τ showing a version: the video, the words being sung, the waveform, and lanes for the lyrics and each MIDI part](docs/screenshot.png)

τ shows the video, the words, the waveform and every MIDI part of a version on
one playhead. Drag across any of them to mark a range and write a comment. τ saves
each comment at once to `annotations.json` in the version's folder, with the
seconds, the bars, and the words or notes under the range.

Choose a version next to τ. Click the picture or press `Space` to play.
Click a lyric to jump to its entrance, or a section above the waveform to
find it in the song. Click stem names at the bottom to hear them alone or
together. **Info** shows the version note and lets you copy its reference.

Press `M` or click **Mark** beside the clock. **Replay** starts a bar before
a single mark (two seconds without a meter), or at the start of a selection.
You can keep listening while you write. Press `Enter` to save, `Shift+Enter`
for a new line or `Esc` to cancel. Open **Feedback** to revisit, edit or copy
the comments. **Keys** at the bottom lists the shortcuts.

Drag across a phrase and choose **Loop**. **Lead-in** cycles through one bar,
two bars and none when the tempo and meter are known. The comment still
covers just the phrase. Close the comment box to keep looping without saving.
Press `Esc` to clear the loop.

A work is a plain folder of versions. τ needs only a mix in each; stems, MIDI,
lyrics and a video are optional. It does not care which tools made them.
`tau --help` is the whole contract: the layout and every field.

Give your agent the [skill](skills/tau/SKILL.md), which tells it how to make a
version and read the feedback:

```sh
npx skills add AirswitchAsa/tau
```

τ serves the page to this machine only. It has no accounts and no database.
MIT licence.

## Development

```sh
pnpm install
pnpm build              # the page, into dist/
node bin/tau.js WORK    # serve a work with the built page
pnpm dev                # the page with live reload, beside a running tau
pnpm check
pnpm test
```

`bin/` is the command and its server, plain JavaScript on Node's own modules.
`src/` is the page: React, and canvases drawn from the audio clock. In the browser
console, `tau.transport.time` is that clock and `tau.frames` the milliseconds of
work in the last and the slowest frame.
