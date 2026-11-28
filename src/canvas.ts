import { useEffect, useRef, useState } from "react";

/** A canvas that fills its box at the screen's pixel density. */
export function useCanvas(height?: number) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: height ?? 0 });
  useEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect();
      setSize({ width: Math.round(box.width), height: Math.round(box.height) });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const canvas = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, size.width * ratio);
    canvas.height = Math.max(1, size.height * ratio);
    canvas.getContext("2d")!.setTransform(ratio, 0, 0, ratio, 0, 0);
  }, [size.width, size.height]);
  return [ref, size] as const;
}
