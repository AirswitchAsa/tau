/** Seconds between the small frames of the video lane. */
const STEP = 2;
const COLUMNS = 12;
const WIDTH = 160;

/**
 * Small frames of the video on one sheet, taken in the page from a second,
 * unseen copy of the video. They arrive one by one; `done` counts them.
 */
export class Film {
  readonly canvas = document.createElement("canvas");
  readonly seconds = STEP;
  readonly columns = COLUMNS;
  readonly width = WIDTH;
  height = 90;
  count = 0;
  done = 0;
  /** The video's length, once known. */
  duration = 0;
  #video = document.createElement("video");

  constructor(
    url: string,
    onDuration: (seconds: number) => void,
    onCover: (frame: HTMLVideoElement) => void,
  ) {
    let opensBlack = false;
    const video = this.#video;
    video.muted = true;
    video.preload = "auto";
    video.addEventListener("loadedmetadata", () => {
      this.duration = video.duration;
      onDuration(video.duration);
      this.count = Math.max(1, Math.ceil(video.duration / STEP));
      this.height = Math.round((WIDTH * video.videoHeight) / video.videoWidth);
      this.canvas.width = COLUMNS * WIDTH;
      this.canvas.height = Math.ceil(this.count / COLUMNS) * this.height;
      video.currentTime = 0.05;
    });
    video.addEventListener("seeked", () => {
      const index = this.done;
      this.canvas
        .getContext("2d")!
        .drawImage(
          video,
          (index % COLUMNS) * WIDTH,
          Math.floor(index / COLUMNS) * this.height,
          WIDTH,
          this.height,
        );
      if (index === 0 || (opensBlack && index >= Math.min(4, this.count - 1) && index < 8)) {
        const pixels = this.canvas
          .getContext("2d")!
          .getImageData(index * WIDTH, 0, WIDTH, this.height).data;
        let light = 0;
        for (let i = 0; i < pixels.length; i += 4)
          light += pixels[i]! + pixels[i + 1]! + pixels[i + 2]!;
        const average = light / (WIDTH * this.height * 3);
        if (index === 0) opensBlack = average < 6;
        else if (average > 24) {
          opensBlack = false;
          onCover(video);
        }
      }
      if (++this.done < this.count)
        video.currentTime = Math.min(this.done * STEP + 0.05, video.duration - 0.05);
      else this.stop();
    });
    video.src = url;
  }

  stop() {
    this.#video.removeAttribute("src");
    this.#video.load();
  }
}
