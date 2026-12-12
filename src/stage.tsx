import { useEffect, useMemo, useRef, useState } from "react";
import { fileUrl } from "./api";
import { Film } from "./film";
import { useFrame } from "./frame";
import { linesAt, voiceHue } from "./lanes";
import { Sleeve } from "./sleeve";
import { clamp, clock, sectionAt } from "./time";
import type { Transport } from "./transport";
import type { Line, Version } from "./types";

export function Stage({
  children,
  version,
  transport,
  onSeek,
  onFilm,
  onVideoDuration,
}: {
  children: React.ReactNode;
  version: Version;
  transport: Transport;
  onSeek: (time: number) => void;
  onFilm: (film: Film | null) => void;
  onVideoDuration: (seconds: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const cover = useRef<HTMLCanvasElement>(null);
  const [poster, setPoster] = useState(false);
  useEffect(() => {
    if (!version.video) return onFilm(null);
    const film = new Film(fileUrl(version.name, version.video), onVideoDuration, (frame) => {
      const canvas = cover.current;
      if (!canvas || !transport.pristine) return;
      canvas.width = Math.min(1280, frame.videoWidth);
      canvas.height = Math.round((canvas.width * frame.videoHeight) / frame.videoWidth);
      canvas.getContext("2d")!.drawImage(frame, 0, 0, canvas.width, canvas.height);
      setPoster(true);
    });
    onFilm(film);
    return () => film.stop();
  }, [version.name, version.video, onFilm, onVideoDuration, transport]);

  const words = useRef(new Map<Line, HTMLSpanElement>());
  const [failed, setFailed] = useState(false);
  const voices = useMemo(() => [...new Set(version.lyrics.map((l) => l.voice))], [version.lyrics]);
  const lyrics = useMemo(() => version.lyrics.toSorted((a, b) => a.start - b.start), [version.lyrics]);
  const [shown, setShown] = useState("");
  useFrame(() => {
    const time = transport.time;
    if (poster && !transport.pristine) setPoster(false);
    const now = linesAt(lyrics, time);
    const key = now.length
      ? now.map((line) => `${line.voice}${line.start}${line.start <= time}`).join()
      : sectionAt(version, time);
    if (key !== shown) setShown(key);
    for (const line of now) {
      if (line.start <= time) {
        const progress = (time - line.start) / (line.end - line.start);
        words.current.get(line)?.style.setProperty("--sung", `${progress * 100}%`);
      }
    }
    const element = video.current;
    if (!element || element.readyState < 1) return;
    if (transport.getState().playing) {
      if (element.paused) {
        if (time >= element.duration) return;
        element.currentTime = time;
        void element.play().catch(() => {});
        return;
      }
      const drift = element.currentTime - time;
      if (Math.abs(drift) > 0.15) element.currentTime = time;
      else element.playbackRate = clamp(1 - drift * 0.8, 0.9, 1.1);
    } else {
      if (!element.paused) element.pause();
      if (!element.seeking && Math.abs(element.currentTime - time) > 0.03) element.currentTime = time;
    }
  });

  return (
    <>
      <button className="screen" aria-label="Toggle playback" onClick={transport.toggle}>
        {version.video && !failed ? (
          <>
            <video
              ref={video}
              src={fileUrl(version.name, version.video)}
              muted
              playsInline
              preload="auto"
              onError={() => setFailed(true)}
            />
            <div className="poster" hidden={!poster}>
              <canvas ref={cover} aria-hidden />
            </div>
          </>
        ) : (
          <Sleeve transport={transport} />
        )}
      </button>
      <div className="now">
        {failed && <p className="warning">This browser cannot play the video.</p>}
        {children ?? (
          <div className="voices">
            {linesAt(lyrics, transport.time).map((line, index) => (
              <div
                className="lyric"
                key={`${line.voice}:${line.start}:${index}`}
                style={{ "--hue": voiceHue(voices.indexOf(line.voice)) } as React.CSSProperties}
              >
                <small>
                  <i />
                  {line.voice}
                  <time>{clock(line.start)}</time>
                </small>
                <button
                  onClick={() => onSeek(line.start)}
                  title={`Jump to ${clock(line.start)}`}
                  className={line.start <= transport.time ? "live" : index ? "next-line" : ""}
                >
                  <span
                    ref={(el) => {
                      if (el) words.current.set(line, el);
                      else words.current.delete(line);
                    }}
                    lang={/[ぁ-ヿ一-龯]/.test(line.text) ? "ja" : undefined}
                  >
                    {line.text}
                  </span>
                </button>
              </div>
            ))}
            {!voices.length && <h2>{sectionAt(version, transport.time)}</h2>}
          </div>
        )}
      </div>
    </>
  );
}
