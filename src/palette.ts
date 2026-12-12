/** The page's colours, read from CSS so the canvases follow the light or dark theme. */
export const P = {
  ink: "",
  cursor: "",
  muted: "",
  faint: "",
  line: "",
  strong: "",
  mark: "",
  partLightness: 0.7,
  /** Grows when the theme changes, so drawn canvases know to redraw. */
  version: 0,
};

export function readPalette() {
  const style = getComputedStyle(document.documentElement);
  const get = (name: string) => style.getPropertyValue(name).trim();
  Object.assign(P, {
    ink: get("--ink"),
    cursor: get("--cursor"),
    muted: get("--muted"),
    faint: get("--faint"),
    line: get("--line"),
    strong: get("--strong"),
    mark: get("--mark"),
    partLightness: Number(get("--part-l")),
    version: P.version + 1,
  });
}

export const hueColor = (hue: number) => `oklch(${P.partLightness} 0.13 ${hue})`;

const STORED = "tau-theme";
type Theme = "light" | "dark";

/** The theme in force: the listener's choice, or else the system's. */
export const theme = (): Theme =>
  (document.documentElement.dataset.theme as Theme | undefined) ??
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

export function setTheme(next: Theme) {
  document.documentElement.dataset.theme = next;
  // A browser that keeps nothing still switches for this visit.
  try {
    localStorage.setItem(STORED, next);
  } catch {}
  readPalette();
}

export function watchPalette() {
  try {
    const kept = localStorage.getItem(STORED);
    if (kept === "light" || kept === "dark") document.documentElement.dataset.theme = kept;
  } catch {}
  readPalette();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", readPalette);
}
