import { clamp } from "./time";

export const MIN_SPAN = 3;
// Where the playhead rests in the window while the view follows it.
const REST = 0.3;
// How fast the view catches up with the playhead, per second.
const CATCH_UP = 9;

/** The stretch of time the timeline shows. It changes every frame, so it is not React state. */
export class View {
  start = 0;
  span = 24;
  duration = 1;
  follow = true;
  /** A pointer is down or a comment is being written: the view stays put. */
  held = false;
  #last = 0;

  reset(duration: number) {
    this.duration = duration;
    this.span = clamp(this.span, MIN_SPAN, duration);
    this.start = clamp(this.start, 0, Math.max(0, duration - this.span));
  }

  get end() {
    return this.start + this.span;
  }

  pan(seconds: number) {
    this.follow = false;
    this.start = clamp(this.start + seconds, 0, Math.max(0, this.duration - this.span));
  }

  /** Put the window's start at a time, as when its box is dragged. */
  moveTo(start: number) {
    this.follow = false;
    this.start = clamp(start, 0, Math.max(0, this.duration - this.span));
  }

  zoom(factor: number, anchor: number) {
    const span = clamp(this.span * factor, MIN_SPAN, this.duration);
    const ratio = (anchor - this.start) / this.span;
    this.span = span;
    this.start = clamp(anchor - ratio * span, 0, Math.max(0, this.duration - span));
  }

  /** Bring a moment into view at once, as after a seek from elsewhere. */
  reveal(time: number) {
    if (time < this.start || time > this.end)
      this.start = clamp(time - this.span * REST, 0, Math.max(0, this.duration - this.span));
  }

  update(time: number, playing: boolean, now: number) {
    const dt = Math.min(0.1, (now - this.#last) / 1000);
    this.#last = now;
    if (!this.follow || this.held || !playing) return;
    const target = clamp(time - this.span * REST, 0, Math.max(0, this.duration - this.span));
    const gap = target - this.start;
    this.start = Math.abs(gap) > this.span ? target : this.start + gap * Math.min(1, dt * CATCH_UP);
  }
}
