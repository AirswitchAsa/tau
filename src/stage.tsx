import { useRef, useState } from "react";
import { fileUrl } from "./api";
import { useFrame } from "./frame";
import { clamp } from "./time";
import type { Transport } from "./transport";
import type { Line, Version } from "./types";

// Beyond this the picture jumps to the sound; under it, it catches up by speed.
const JUMP_SECONDS = 0.15;
const PAUSED_TOLERANCE = 0.03;
// The glow behind the picture is a few pixels of it, redrawn this often.
const GLOW_EVERY = 5;

/** The line a voice sings now, or else the one it sings next. */
function lineFor(lines: Line[], voice: string, time: number) {
  let next: Line | undefined;
  for (const line of lines) {
    if (line.voice !== voice || line.end <= time) continue;
    if (line.start <= time) return { line, live: true };
    if (!next || line.start < next.start) next = line;
  }
  return { line: next, live: false };
}

/** The video, slaved to the audio clock, and the words being sung or spoken now. */
export function Stage({ version, transport }: { version: Version; transport: Transport }) {
  const video = useRef<HTMLVideoElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const words = useRef(new Map<string, HTMLParagraphElement>());
  const count = useRef(0);
  const [shown, setShown] = useState("");
  const voices = [...new Set(version.lyrics.map((line) => line.voice))];

  useFrame(() => {
    const time = transport.time;
    const now = voices.map((voice) => lineFor(version.lyrics, voice, time));
    const key = now.map(({ line, live }) => `${line?.start}${live}`).join();
    if (key !== shown) setShown(key);
    now.forEach(({ line, live }, index) => {
      const progress = live && line ? (time - line.start) / (line.end - line.start) : 0;
      words.current.get(voices[index]!)?.style.setProperty("--sung", `${progress * 100}%`);
    });
    const element = video.current;
    if (!element || element.readyState < 1) return;
    if (count.current++ % GLOW_EVERY === 0 && element.readyState >= 2) {
      const canvas = glow.current!;
      canvas.getContext("2d")!.drawImage(element, 0, 0, canvas.width, canvas.height);
    }
    if (transport.getState().playing) {
      if (element.paused) {
        element.currentTime = time;
        void element.play().catch(() => {});
        return;
      }
      const drift = element.currentTime - time;
      if (Math.abs(drift) > JUMP_SECONDS) element.currentTime = time;
      else element.playbackRate = clamp(1 - drift * 0.8, 0.9, 1.1);
    } else {
      if (!element.paused) element.pause();
      if (!element.seeking && Math.abs(element.currentTime - time) > PAUSED_TOLERANCE)
        element.currentTime = time;
    }
  });

  const time = transport.time;
  return (
    <section className={version.video || voices.length ? "stage" : "stage bare"}>
      {version.video && (
        <div className="screen">
          <canvas ref={glow} className="glow" width={32} height={18} />
          <video
            ref={video}
            key={version.name}
            src={fileUrl(version.name, version.video)}
            muted
            playsInline
            preload="auto"
            onClick={transport.toggle}
          />
        </div>
      )}
      <div className="now">
        <header>
          <small>
            <b>{version.name}</b>
            {version.tempo && <span>{version.tempo} BPM</span>}
            {version.meter && <span>{version.meter.join("/")}</span>}
          </small>
          {version.note && <p title={version.note}>{version.note}</p>}
          {version.warnings.map((warning) => (
            <p key={warning} className="warning">
              {warning}
            </p>
          ))}
        </header>
        {voices.map((voice) => {
          const { line, live } = lineFor(version.lyrics, voice, time);
          return (
            <div key={voice} className="voice">
              <small>{voice}</small>
              <p
                ref={(element) => {
                  if (element) words.current.set(voice, element);
                  else words.current.delete(voice);
                }}
                className={`${line?.kind ?? ""} ${live ? "live" : "next"}`}
              >
                {line?.text ?? " "}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
