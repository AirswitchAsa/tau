import { useEffect, useRef } from "react";
import { setTheme, theme } from "./palette";
import type { Work } from "./types";

const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function Versions({
  work,
  selected,
  onSelect,
}: {
  work: Work;
  selected: string;
  onSelect: (name: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);
  return (
    <nav className="versions" aria-label="Versions">
      <b>τ</b>
      <div ref={list}>
        {work.versions.map((v) => (
          <button
            key={v.name}
            aria-current={selected === v.name ? "true" : undefined}
            title={`${date.format(new Date(v.created))} · ${v.annotations} comments`}
            onClick={() => onSelect(v.name)}
          >
            {v.name}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function Theme() {
  return (
    <button
      className="theme"
      title="Switch between light and dark"
      aria-label="Switch between light and dark"
      onClick={() => setTheme(theme() === "dark" ? "light" : "dark")}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" fill="none" />
        <path d="M8 1a7 7 0 0 1 0 14Z" fill="currentColor" />
      </svg>
    </button>
  );
}
