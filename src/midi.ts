import type { Part } from "./types";

export type Score = {
  tempo: number;
  meter: [number, number];
  parts: Part[];
  /** The file changes tempo or meter, which the bar count ignores. */
  changes: boolean;
};

const DRUM_CHANNEL = 9;

/** Read a Standard MIDI File: the first tempo and meter, and each track's notes in seconds. */
export function parseMidi(buffer: ArrayBuffer): Score {
  const data = new DataView(buffer);
  let at = 0;
  const byte = () => data.getUint8(at++);
  const text = (length: number) =>
    new TextDecoder().decode(new Uint8Array(buffer, (at += length) - length, length));
  const variable = () => {
    let value = 0;
    for (let next = 0x80; next & 0x80; ) value = (value << 7) | ((next = byte()) & 0x7f);
    return value;
  };
  if (text(4) !== "MThd") throw new Error("score.mid is not a MIDI file.");
  const division = data.getUint16(12);
  if (division & 0x8000) throw new Error("score.mid counts time in frames, not beats.");
  at = 8 + data.getUint32(4);

  const tempos: number[] = [];
  const meters: [number, number][] = [];
  const tracks: { name: string; drums: boolean; notes: [number, number, number, number][] }[] = [];
  while (at < data.byteLength) {
    const kind = text(4);
    const end = at + 4 + data.getUint32(at);
    at += 4;
    if (kind !== "MTrk") {
      at = end;
      continue;
    }
    const track = { name: "", drums: false, notes: [] as [number, number, number, number][] };
    const sounding = new Map<number, [tick: number, velocity: number]>();
    let tick = 0;
    let status = 0;
    while (at < end) {
      tick += variable();
      // A data byte here repeats the last status.
      if (data.getUint8(at) & 0x80) status = byte();
      if (status === 0xff) {
        const meta = byte();
        const length = variable();
        if (meta === 0x51)
          tempos.push((data.getUint8(at) << 16) | (data.getUint8(at + 1) << 8) | data.getUint8(at + 2));
        else if (meta === 0x58) meters.push([data.getUint8(at), 2 ** data.getUint8(at + 1)]);
        if (meta === 0x03) track.name = text(length);
        else at += length;
      } else if (status === 0xf0 || status === 0xf7) at += variable();
      else {
        const type = status & 0xf0;
        const channel = status & 0x0f;
        const first = byte();
        const second = type === 0xc0 || type === 0xd0 ? 0 : byte();
        if (type !== 0x80 && type !== 0x90) continue;
        const key = (channel << 7) | first;
        const begun = sounding.get(key);
        if (begun) {
          track.notes.push([begun[0], tick - begun[0], first, begun[1]]);
          sounding.delete(key);
        }
        if (type === 0x90 && second) {
          sounding.set(key, [tick, second]);
          track.drums ||= channel === DRUM_CHANNEL;
        }
      }
    }
    at = end;
    tracks.push(track);
  }

  const tempo = tempos[0] ?? 500000;
  const second = tempo / 1e6 / division;
  const round = (ticks: number) => Math.round(ticks * second * 1e4) / 1e4;
  return {
    tempo: Math.round(6e11 / tempo) / 1e4,
    meter: meters[0] ?? [4, 4],
    changes: new Set(tempos).size > 1 || new Set(meters.map(String)).size > 1,
    parts: tracks
      .map((track, index) => ({
        name: track.name || `track ${index}`,
        drums: track.drums,
        notes: track.notes
          .sort((a, b) => a[0] - b[0])
          .map(([start, length, pitch, velocity]): Part["notes"][number] => [
            round(start),
            round(length),
            pitch,
            velocity,
          ]),
      }))
      .filter((part) => part.notes.length),
  };
}
