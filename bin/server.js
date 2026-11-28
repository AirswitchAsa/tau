// @ts-check
import { createReadStream } from "node:fs";
import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = fileURLToPath(new URL("../dist", import.meta.url));
const AUDIO = [".wav", ".flac", ".mp3", ".m4a", ".ogg"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PORT = 4747;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".mid": "audio/midi",
};

/** A fault in the work folder that its author can fix; the page shows the message. */
class Problem extends Error {}

const number = (/** @type {unknown} */ value) => typeof value === "number" && isFinite(value);

/** @returns {Promise<any>} The file's JSON, or `fallback` when the file is absent. */
async function read(/** @type {string} */ path, /** @type {unknown} */ fallback) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return fallback;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Problem(`${path.split(sep).pop()} is not JSON.`);
  }
}

const names = async (/** @type {string} */ folder) =>
  (await readdir(folder, { withFileTypes: true })).filter((entry) => NAME.test(entry.name));

const mixOf = (/** @type {string[]} */ files) =>
  files.filter((file) => file.startsWith("mix.") && AUDIO.includes(extname(file)));

async function annotationsOf(/** @type {string} */ folder) {
  const marks = await read(join(folder, "annotations.json"), []);
  if (!Array.isArray(marks)) throw new Problem("annotations.json must be a list.");
  return marks;
}

/** Every folder with a mix is a version; the highest name is the newest. Its date is the mix's. */
async function versions(/** @type {string} */ work) {
  const found = [];
  for (const entry of await names(work)) {
    if (!entry.isDirectory()) continue;
    const folder = join(work, entry.name);
    const [mix] = mixOf(await readdir(folder));
    if (!mix) continue;
    const marks = await annotationsOf(folder).catch(() => []);
    const { mtime } = await stat(join(folder, mix));
    found.push({ name: entry.name, created: mtime.toISOString(), annotations: marks.length });
  }
  return found.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
}

function checkManifest(/** @type {any} */ manifest) {
  const { note = "", sections = [], tempo = null, meter = null } = manifest ?? {};
  const ok =
    typeof note === "string" &&
    Array.isArray(sections) &&
    sections.every((s) => typeof s?.name === "string" && number(s.bar) && s.bar >= 1) &&
    (tempo === null || (number(tempo) && tempo > 0)) &&
    (meter === null || (Array.isArray(meter) && meter.length === 2 && meter.every((n) => number(n) && n >= 1)));
  if (!ok)
    throw new Problem(
      "version.json may hold note (text), sections ([{name, bar}]), tempo (BPM) and meter ([beats, unit]).",
    );
  return { note, sections, tempo, meter };
}

function checkLyrics(/** @type {any} */ lines) {
  if (!Array.isArray(lines)) throw new Problem("lyrics.json must be a list of lines.");
  lines.forEach((line, index) => {
    const ok =
      typeof line?.voice === "string" &&
      typeof line.text === "string" &&
      number(line.start) &&
      number(line.end) &&
      0 <= line.start &&
      line.start <= line.end &&
      (line.kind === undefined || line.kind === "spoken");
    if (!ok)
      throw new Problem(
        `lyrics.json line ${index + 1} needs voice, text, and start <= end in seconds; kind is only ever "spoken".`,
      );
  });
  return lines;
}

/** Everything the page needs to show one version, but its media. */
async function describe(/** @type {string} */ work, /** @type {string} */ name) {
  const folder = join(work, name);
  const files = await readdir(folder);
  const mix = mixOf(files);
  if (mix.length !== 1) throw new Problem(`${name} needs exactly one mix file (${AUDIO.join(", ")}).`);
  const stems = files.includes("stems") ? await readdir(join(folder, "stems")) : [];
  return {
    name,
    ...checkManifest(await read(join(folder, "version.json"), {})),
    mix: mix[0],
    stems: stems
      .filter((file) => AUDIO.includes(extname(file)) && NAME.test(file))
      .sort()
      .map((file) => ({ name: file.slice(0, -extname(file).length), file: `stems/${file}` })),
    score: files.includes("score.mid") ? "score.mid" : null,
    video: files.includes("video.mp4") ? "video.mp4" : null,
    lyrics: checkLyrics(await read(join(folder, "lyrics.json"), [])),
    annotations: await annotationsOf(folder),
  };
}

async function saveAnnotations(/** @type {string} */ folder, /** @type {any} */ items) {
  if (!Array.isArray(items)) throw new Problem("annotations must be a list.");
  const kept = items.map((item) => {
    const ok =
      ["id", "lane", "text"].every((key) => typeof item?.[key] === "string") &&
      item.text.trim() &&
      number(item.start) &&
      number(item.end) &&
      0 <= item.start &&
      item.start <= item.end;
    if (!ok) throw new Problem("An annotation needs id, lane, text, and start <= end.");
    return {
      id: item.id,
      lane: item.lane,
      start: Math.round(item.start * 1000) / 1000,
      end: Math.round(item.end * 1000) / 1000,
      bars: String(item.bars ?? ""),
      text: item.text.trim(),
      context: String(item.context ?? ""),
    };
  });
  kept.sort((a, b) => a.start - b.start || a.end - b.end);
  const path = join(folder, "annotations.json");
  await writeFile(`${path}.tmp`, `${JSON.stringify(kept, null, 2)}\n`);
  await rename(`${path}.tmp`, path);
  return kept;
}

/** A file under `root`, never one outside it. */
async function inside(/** @type {string} */ root, /** @type {string[]} */ parts) {
  const path = resolve(root, ...parts);
  if (!path.startsWith(resolve(root) + sep) || !(await stat(path)).isFile())
    throw Object.assign(new Error("Not found."), { code: "ENOENT" });
  return path;
}

async function sendFile(
  /** @type {import("node:http").IncomingMessage} */ request,
  /** @type {import("node:http").ServerResponse} */ response,
  /** @type {string} */ path,
  /** @type {string} */ cache,
) {
  const { size } = await stat(path);
  const headers = {
    "Content-Type": TYPES[/** @type {keyof typeof TYPES} */ (extname(path))] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": cache,
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else start = Math.max(0, size - Number(range[2]));
    if (start > end) {
      response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      return;
    }
    response.writeHead(206, {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": end - start + 1,
    });
  } else response.writeHead(200, { ...headers, "Content-Length": size });
  if (size) createReadStream(path, { start, end }).pipe(response);
  else response.end();
}

async function body(/** @type {import("node:http").IncomingMessage} */ request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Problem("The request is not JSON.");
  }
}

/**
 * Serve one work folder to this machine only.
 * @param {string} work
 * @param {{ port?: number, site?: string }} [options] Port 0 asks for any free one.
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export async function serve(work, { port = PORT, site = SITE } = {}) {
  work = resolve(work);
  const server = createServer(async (request, response) => {
    const json = (/** @type {unknown} */ value, status = 200) =>
      response
        .writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
        .end(JSON.stringify(value));
    try {
      const parts = new URL(request.url ?? "/", "http://x").pathname
        .split("/")
        .filter(Boolean)
        .map(decodeURIComponent);
      const [root, second, ...rest] = parts;
      const versioned = (root === "api" && second === "versions") || root === "files";
      // The version a request names, whichever kind of request it is.
      const name = (root === "files" ? second : rest[0]) ?? "";
      if (versioned && !NAME.test(name)) json({ error: "Not found." }, 404);
      else if (request.method === "GET" && parts.join("/") === "api/work")
        json({ title: work.split(sep).pop(), versions: await versions(work) });
      else if (request.method === "GET" && parts.length === 3 && parts[1] === "versions")
        json(await describe(work, name));
      else if (request.method === "PUT" && parts.length === 4 && parts[3] === "annotations") {
        await stat(join(work, name));
        json(await saveAnnotations(join(work, name), await body(request)));
      } else if (request.method === "GET" && root === "files" && rest.length)
        await sendFile(request, response, await inside(join(work, name), rest), "no-cache");
      else if (request.method === "GET") {
        const path = await inside(site, parts.length ? parts : ["index.html"]).catch(() =>
          join(site, "index.html"),
        );
        const hashed = path.includes(`${sep}assets${sep}`);
        await sendFile(request, response, path, hashed ? "max-age=31536000, immutable" : "no-cache");
      } else json({ error: "Not found." }, 404);
    } catch (error) {
      const missing = /** @type {{ code?: string }} */ (error).code === "ENOENT";
      if (response.headersSent) response.destroy();
      else if (error instanceof Problem) json({ error: error.message }, 400);
      else json({ error: missing ? "Not found." : String(error) }, missing ? 404 : 500);
    }
  });
  const listen = (/** @type {number} */ on) =>
    new Promise((done, fail) => server.once("error", fail).listen(on, "127.0.0.1", () => done(null)));
  // The usual port keeps the address stable; when it is taken, any free one will do.
  await listen(port).catch((error) => (error.code === "EADDRINUSE" ? listen(0) : Promise.reject(error)));
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () => new Promise((done) => (server.closeAllConnections(), server.close(() => done()))),
  };
}
