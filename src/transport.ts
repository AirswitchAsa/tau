import { fileUrl } from "./api";
import { barSeconds, clamp } from "./time";
import type { Range, Version } from "./types";
import { LENGTH_TOLERANCE } from "./version";

export type TransportState = {
  playing: boolean;
  loading: boolean;
  error: string;
  solo: ReadonlySet<string>;
  loop: Range | null;
  lead: number;
};

type Take = {
  version: Version;
  buffers: Map<string, AudioBuffer>;
};

export const PEAK_RATE = 200;
const FADE = 0.012;

function loopStart(loop: Range, bar: number | null, lead: number) {
  return Math.max(0, loop.start - (bar ?? 0) * lead);
}

export class Transport {
  #context: AudioContext | null = null;
  #take: Take | null = null;
  #gain: GainNode | null = null;
  #sources: AudioBufferSourceNode[] = [];
  #offset = 0;
  #startedAt = 0;
  #state: TransportState = {
    playing: false,
    loading: false,
    error: "",
    solo: new Set(),
    loop: null,
    lead: 0,
  };
  #listeners = new Set<() => void>();
  duration = 0;
  pristine = true;
  peaks: Float32Array = new Float32Array(0);

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  getState = () => this.#state;
  #set(patch: Partial<TransportState>) {
    this.#state = { ...this.#state, ...patch };
    for (const listener of this.#listeners) listener();
  }

  get #audio() {
    return (this.#context ??= new AudioContext({ latencyHint: "interactive" }));
  }

  get loop() {
    const { loop, lead } = this.#state;
    if (!loop || !this.#take) return null;
    return { start: loopStart(loop, barSeconds(this.#take.version), lead), end: loop.end };
  }

  get time(): number {
    return this.#position(this.#context?.outputLatency || 0);
  }

  // The next sample to schedule is ahead of the sound at the speakers.
  #position(latency = 0) {
    const context = this.#context;
    if (!this.#state.playing || !context) return this.#offset;
    const heard = context.currentTime - this.#startedAt - latency;
    const position = this.#offset + Math.max(0, heard);
    const loop = this.loop;
    if (loop && position >= loop.end)
      return loop.start + ((position - loop.start) % (loop.end - loop.start));
    return Math.min(position, this.duration);
  }

  async decode(version: string, file: string) {
    const response = await fetch(fileUrl(version, file));
    if (!response.ok) throw new Error(`Cannot load ${file}.`);
    return this.#audio.decodeAudioData(await response.arrayBuffer());
  }

  load(version: Version, mix: AudioBuffer) {
    const at = this.#position();
    const resume = this.#state.playing;
    this.#stop();
    this.#take = { version, buffers: new Map([["mix", mix]]) };
    this.duration = version.duration;
    this.peaks = peaks(mix);
    this.#offset = clamp(at, 0, this.duration);
    this.pristine = this.#offset === 0;
    this.#set({ loading: false, error: "", solo: new Set(), loop: null, lead: 0, playing: false });
    if (resume) this.play();
  }

  #start() {
    if (!this.#take) return;
    const context = this.#audio;
    const when = context.currentTime;
    const gain = context.createGain();
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + FADE);
    this.#gain = gain;
    const loop = this.loop;
    if (loop && (this.#offset < loop.start || this.#offset >= loop.end)) this.#offset = loop.start;
    const { solo } = this.#state;
    for (const name of solo.size ? solo : ["mix"]) {
      const source = context.createBufferSource();
      source.buffer = this.#take.buffers.get(name)!;
      if (loop) {
        source.loop = true;
        source.loopStart = loop.start;
        source.loopEnd = loop.end;
      }
      source.connect(gain);
      source.start(when, this.#offset);
      this.#sources.push(source);
    }
    this.#startedAt = when;
  }

  #stop() {
    const gain = this.#gain;
    if (!gain) return;
    const now = this.#audio.currentTime;
    const level = gain.gain.value;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE);
    for (const source of this.#sources) source.stop(now + FADE);
    this.#sources = [];
    this.#gain = null;
  }

  play = () => {
    if (this.#state.playing || !this.#take) return;
    this.pristine = false;
    void this.#audio.resume();
    if (this.#offset >= this.duration) this.#offset = 0;
    this.#start();
    this.#set({ playing: true });
  };

  pause = () => {
    if (!this.#state.playing) return;
    this.#offset = this.time;
    this.#stop();
    this.#set({ playing: false });
  };

  toggle = () => (this.#state.playing ? this.pause() : this.play());

  seek = (seconds: number) => {
    this.pristine = false;
    const loop = this.loop;
    if (loop && (seconds < loop.start || seconds >= loop.end)) this.#set({ loop: null, lead: 0 });
    this.#offset = clamp(seconds, 0, this.duration);
    if (!this.#state.playing) return;
    this.#stop();
    this.#start();
  };

  setLoop = (range: Range | null, lead = 0) => {
    if (!range && !this.#state.loop) return;
    const at = this.#position();
    const end = Math.min(range?.end ?? 0, this.duration);
    const loop = range && end > range.start ? { start: range.start, end } : null;
    this.#set({ loop, lead: loop ? lead : 0 });
    this.seek(this.loop?.start ?? at);
  };

  tick() {
    if (this.#state.playing && !this.#state.loop && this.time >= this.duration) this.pause();
  }

  async #stem(take: Take, name: string) {
    if (take.buffers.has(name)) return;
    const stem = take.version.stems.find((s) => s.name === name);
    if (!stem) throw new Error(`No ${name} stem in ${take.version.name}.`);
    const buffer = await this.decode(take.version.name, stem.file);
    if (Math.abs(buffer.duration - take.version.duration) > LENGTH_TOLERANCE)
      throw new Error(`${stem.file} is not as long as the mix.`);
    take.buffers.set(name, buffer);
  }

  async toggleSolo(name: string) {
    const take = this.#take;
    if (!take || this.#state.loading) return;
    const solo = new Set(this.#state.solo);
    this.#set({ loading: true, error: "" });
    try {
      if (!solo.delete(name)) {
        await this.#stem(take, name);
        solo.add(name);
      }
      if (take !== this.#take) return;
      this.#set({ solo });
      if (this.#state.playing) this.seek(this.#position());
    } catch (error) {
      if (take === this.#take)
        this.#set({ error: error instanceof Error ? error.message : "Stems failed." });
    } finally {
      if (take === this.#take) this.#set({ loading: false });
    }
  }
}

function peaks(buffer: AudioBuffer): Float32Array {
  const step = buffer.sampleRate / PEAK_RATE;
  const bins = Math.ceil(buffer.length / step);
  const out = new Float32Array(bins * 2);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  for (let bin = 0; bin < bins; bin++) {
    let low = 0;
    let high = 0;
    const end = Math.min(buffer.length, Math.floor((bin + 1) * step));
    for (let i = Math.floor(bin * step); i < end; i++)
      for (const data of channels) {
        const sample = data[i]!;
        if (sample < low) low = sample;
        else if (sample > high) high = sample;
      }
    out[bin * 2] = low;
    out[bin * 2 + 1] = high;
  }
  return out;
}
