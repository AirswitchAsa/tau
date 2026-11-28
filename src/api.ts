import { parseMidi, type Score } from "./midi";
import type { Annotation, Described, Work } from "./types";

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
  return body as T;
}

export const fileUrl = (version: string, file: string) =>
  `/files/${encodeURIComponent(version)}/${file}`;
export const getWork = () => fetch("/api/work").then(json<Work>);
export const getVersion = (name: string) =>
  fetch(`/api/versions/${encodeURIComponent(name)}`).then(json<Described>);
export async function getScore(version: string, file: string): Promise<Score> {
  const response = await fetch(fileUrl(version, file));
  if (!response.ok) throw new Error(`Cannot load ${file}.`);
  return parseMidi(await response.arrayBuffer());
}
export const saveAnnotations = (version: string, annotations: Annotation[]) =>
  fetch(`/api/versions/${encodeURIComponent(version)}/annotations`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(annotations),
  }).then(json<Annotation[]>);
