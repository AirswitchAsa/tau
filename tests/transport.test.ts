import assert from "node:assert/strict";
import { test } from "node:test";
import { linesAt } from "../src/lanes.ts";
import { Transport } from "../src/transport.ts";
import type { Version } from "../src/types.ts";

function mix(amplitude: number) {
  const samples = new Float32Array(200 * 10);
  samples.fill(amplitude);
  return {
    numberOfChannels: 1,
    sampleRate: 200,
    length: samples.length,
    getChannelData: () => samples,
    duration: 10,
  } as unknown as AudioBuffer;
}

const first = {
  name: "v1",
  tempo: 120,
  meter: [4, 4],
  duration: 10,
  stems: [{ name: "voice", file: "voice.flac" }],
} as Version;

test("a lead-in repeats with the phrase but leaves the selected bars intact", () => {
  const player = new Transport();
  player.load(first, mix(0.5));
  player.setLoop({ start: 6, end: 8 }, 2);
  assert.equal(player.time, 2);
  assert.deepEqual(player.getState().loop, { start: 6, end: 8 });
  assert.deepEqual(player.loop, { start: 2, end: 8 });
  player.setLoop({ start: 1, end: 2 }, 2);
  assert.equal(player.time, 0);
  player.seek(8);
  assert.equal(player.loop, null);
});

test("solo loads only the selected instrument and reuses it until the version changes", async () => {
  const player = new Transport();
  const files: string[] = [];
  player.decode = async (version, file) => {
    files.push(`${version}/${file}`);
    return mix(0.25);
  };
  player.load({ ...first, stems: [...first.stems, { name: "keys", file: "keys.flac" }] }, mix(1));
  await player.toggleSolo("voice");
  await player.toggleSolo("voice");
  await player.toggleSolo("voice");
  assert.deepEqual([...player.getState().solo], ["voice"]);
  player.seek(5);
  player.load({ ...first, name: "v2" }, mix(1));
  assert.equal(player.time, 5);
  assert.equal(player.getState().solo.size, 0);
  await player.toggleSolo("voice");
  assert.deepEqual(files, ["v1/voice.flac", "v2/voice.flac"]);
});

test("the next lyric follows the song and all active voices stay visible", () => {
  const call = { voice: "a", start: 0, end: 1, text: "call" };
  const reply = { voice: "a", start: 2, end: 4, text: "reply" };
  const echo = { voice: "b", start: 3, end: 5, text: "echo" };
  const high = { voice: "c", start: 3, end: 4, text: "higher" };
  const song = [call, reply, echo, high];
  assert.deepEqual(linesAt(song, 0), [call, reply]);
  assert.deepEqual(linesAt(song, 3), [reply, echo, high]);
  assert.deepEqual(linesAt(song, 4), [echo]);
});
