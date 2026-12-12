import { useMemo, useRef } from "react";
import { useFrame } from "./frame";
import type { Transport } from "./transport";

// A stack of traces, each taken from one passage of the recording.
const ROWS = 72;
const COLS = 120;

function traces(peaks: Float32Array) {
  const size = peaks.length / 2;
  const step = size / (ROWS * COLS);
  const levels = Array.from({ length: ROWS * COLS }, (_, cell) => {
    let total = 0;
    const start = Math.floor(cell * step);
    const end = Math.min(size, Math.ceil((cell + 1) * step));
    for (let i = start; i < end; i++) total += Math.max(peaks[2 * i + 1]!, -peaks[2 * i]!);
    return total / (end - start);
  });
  const peak = Math.max(0.01, ...levels);
  return Array.from({ length: ROWS }, (_, row) => {
    const path = new Path2D();
    let height = 0;
    for (let x = 0; x < COLS; x++) {
      const level = levels[row * COLS + x]! / peak;
      const window = Math.sin((Math.PI * x) / (COLS - 1)) ** 2;
      height += (window * level * 300 - height) * 0.4;
      path.lineTo(x * 9 + row * 1.8, 233 + row * 6 - height);
    }
    return path;
  });
}

export function Sleeve({ transport }: { transport: Transport }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paths = useMemo(() => traces(transport.peaks), [transport.peaks]);
  const last = useRef(-1);
  useFrame(() => {
    const row = Math.min(ROWS - 1, Math.floor((ROWS * transport.time) / transport.duration));
    if (last.current === row) return;
    last.current = row;
    const c = canvas.current!.getContext("2d")!;
    c.clearRect(0, 0, 1200, 675);
    c.strokeStyle = "#ff461c";
    c.lineWidth = 1.65;
    for (const path of paths) c.stroke(path);
    c.strokeStyle = "#727272";
    c.lineWidth = 4;
    c.stroke(paths[row]!);
  });
  return <canvas ref={canvas} width="1200" height="675" aria-hidden />;
}
