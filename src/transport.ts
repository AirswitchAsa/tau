import { fileUrl } from "./api";
import { clamp } from "./time";
import type { Range, Version } from "./types";
import { LENGTH_TOLERANCE } from "./version";

type Media = Pick<Version, "name" | "mix" | "stems">;


export type TransportState = {
  playing: boolean;
  loading: boolean;
  error: string;
  /** Stems heard alone; empty plays the mix. */
  solo: ReadonlySet<string>;
  loop: Range | null;
};

/** Peak bins a second of audio; enough for the closest zoom. */
export const PEAK_RATE = 200;
// Seconds between asking for sound and its first sample, so all sources start together.
const LEAD = 0.04;
const FADE = 0.015;

/**
 * The one clock. The mix and the stems play as buffers started on the same
 * sample; `time` is what the listener hears now, which the picture follows.
 */
export class Transport {
  #context: AudioContext | null = null;
  #buffers = new Map<string, AudioBuffer>();
  #gains = new Map<string, GainNode>();
  #sources: AudioBufferSourceNode[] = [];
  #version: Media | null = null;
  #offset = 0;
  #startedAt = 0;
  #generation = 0;
  #state: TransportState = {
    playing: false,
    loading: false,
    error: "",
    solo: new Set(),
    loop: null,
  };
  #listeners = new Set<() => void>();
  duration = 0;
  /** Min and max per bin of the mix, PEAK_RATE bins a second. */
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
    return (this.#context ??= new AudioContext({ latencyHint: "playback" }));
  }

  get time(): number {
    const context = this.#context;
    if (!this.#state.playing || !context) return this.#offset;
    const heard = context.currentTime - this.#startedAt - (context.outputLatency || 0);
    return clamp(this.#offset + Math.max(0, heard), 0, this.duration);
  }

  async #decode(version: string, file: string) {
    const response = await fetch(fileUrl(version, file));
    if (!response.ok) throw new Error(`Cannot load ${file}.`);
    return this.#audio.decodeAudioData(await response.arrayBuffer());
  }

  /**
   * Swap in a version, keeping the position so two versions compare in place.
   * Resolves to the mix's length, or null when another load overtook this one.
   */
  async load(version: Media): Promise<number | null> {
    const generation = ++this.#generation;
    const resume = this.#state.playing;
    const at = this.time;
    this.#stop();
    this.#version = version;
    this.#buffers = new Map();
    this.#set({ playing: false, loading: true, error: "", solo: new Set(), loop: null });
    try {
      const mix = await this.#decode(version.name, version.mix);
      if (generation !== this.#generation) return null;
      this.#buffers.set("mix", mix);
      this.peaks = peaks(mix);
      this.duration = mix.duration;
      this.#offset = clamp(at, 0, mix.duration);
      this.#set({ loading: false });
      if (resume) this.play();
      return mix.duration;
    } catch (error) {
      if (generation === this.#generation)
        this.#set({ loading: false, error: error instanceof Error ? error.message : "Audio failed." });
      return null;
    }
  }

  #start() {
    const context = this.#audio;
    const when = context.currentTime + LEAD;
    for (const [name, buffer] of this.#buffers) {
      let gain = this.#gains.get(name);
      if (!gain) {
        gain = context.createGain();
        gain.connect(context.destination);
        this.#gains.set(name, gain);
      }
      gain.gain.value = this.#level(name);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start(when, this.#offset);
      this.#sources.push(source);
    }
    this.#startedAt = when;
  }

  #stop() {
    for (const source of this.#sources) {
      source.stop();
      source.disconnect();
    }
    this.#sources = [];
  }

  #level(name: string) {
    const { solo } = this.#state;
    return name === "mix" ? (solo.size ? 0 : 1) : solo.has(name) ? 1 : 0;
  }

  play = () => {
    if (this.#state.playing || this.#state.loading || !this.#buffers.size) return;
    void this.#audio.resume();
    if (this.#offset >= this.duration - 0.05) this.#offset = 0;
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
    this.#offset = clamp(seconds, 0, this.duration);
    if (!this.#state.playing) return;
    this.#stop();
    this.#start();
  };

  setLoop = (loop: Range | null) => this.#set({ loop });

  /** Call once a frame: ends playback at the end and wraps the loop. */
  tick() {
    if (!this.#state.playing) return;
    const time = this.time;
    const { loop } = this.#state;
    if (loop && loop.end > loop.start && (time >= loop.end || time < loop.start - 0.5))
      this.seek(loop.start);
    else if (time >= this.duration) {
      this.#offset = this.duration;
      this.#stop();
      this.#set({ playing: false });
    }
  }

  /** Hear one stem alone, or several together; the first use loads the stems. */
  async toggleSolo(name: string) {
    const version = this.#version;
    if (!version) return;
    const generation = this.#generation;
    if (this.#buffers.size === 1 && version.stems.length) {
      this.#set({ loading: true });
      try {
        const buffers = await Promise.all(
          version.stems.map((stem) => this.#decode(version.name, stem.file)),
        );
        if (generation !== this.#generation) return;
        version.stems.forEach((stem, index) => this.#buffers.set(stem.name, buffers[index]!));
        const odd = version.stems.find(
          (_, index) => Math.abs(buffers[index]!.duration - this.duration) > LENGTH_TOLERANCE,
        );
        if (odd) this.#set({ error: `${odd.file} is not as long as the mix.` });
      } catch (error) {
        if (generation === this.#generation)
          this.#set({ loading: false, error: error instanceof Error ? error.message : "Stems failed." });
        return;
      }
      const playing = this.#state.playing;
      if (playing) {
        this.#offset = this.time;
        this.#stop();
      }
      this.#set({ loading: false });
      if (playing) this.#start();
    }
    const solo = new Set(this.#state.solo);
    if (!solo.delete(name)) solo.add(name);
    this.#set({ solo });
    const now = this.#audio.currentTime;
    for (const [key, gain] of this.#gains)
      gain.gain.setTargetAtTime(this.#level(key), now, FADE);
  }
}

function peaks(buffer: AudioBuffer): Float32Array {
  const step = buffer.sampleRate / PEAK_RATE;
  const bins = Math.ceil(buffer.length / step);
  const out = new Float32Array(bins * 2);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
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
