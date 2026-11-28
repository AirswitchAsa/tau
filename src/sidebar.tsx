import { useState } from "react";
import { Icon } from "./icons";
import { setTheme, theme } from "./palette";
import type { Work } from "./types";

const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function Sidebar({
  work,
  selected,
  onSelect,
  onCopy,
}: {
  work: Work;
  selected: string;
  onSelect: (name: string) => void;
  onCopy: (reference: string) => void;
}) {
  const [shown, setShown] = useState(theme);
  const other = shown === "dark" ? "light" : "dark";
  return (
    <nav className="sidebar">
      <header>
        <small>τ</small>
        <button
          className="tool"
          title={`Switch to ${other}`}
          onClick={() => {
            setTheme(other);
            setShown(other);
          }}
        >
          <Icon name={shown === "dark" ? "sun" : "moon"} />
        </button>
        <h1>{work.title}</h1>
      </header>
      <h2>Versions</h2>
      <ol>
        {work.versions.map((version) => (
          <li key={version.name} className={version.name === selected ? "selected" : ""}>
            <button className="version" onClick={() => onSelect(version.name)}>
              <span className="name">{version.name}</span>
              {version.annotations > 0 && <span className="count">{version.annotations}</span>}
              <time>{date.format(new Date(version.created))}</time>
            </button>
            <button
              className="copy"
              title={`Copy ${work.title}/${version.name}`}
              onClick={() => onCopy(`${work.title}/${version.name}`)}
            >
              <Icon name="copy" size={13} />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
