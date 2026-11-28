import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { serve } from "../bin/server.js";

let work: string;
let url: string;
let close: () => Promise<void>;

const get = (path: string, headers: Record<string, string> = {}) => fetch(url + path, { headers });
const put = (version: string, annotations: unknown) =>
  fetch(`${url}api/versions/${version}/annotations`, {
    method: "PUT",
    body: JSON.stringify(annotations),
  });

before(async () => {
  const root = await mkdtemp(join(tmpdir(), "tau-"));
  work = join(root, "Piece");
  const site = join(root, "site");
  for (const folder of ["v2", "v10", "v10/stems", "notes", "broken"])
    await mkdir(join(work, folder), { recursive: true });
  await mkdir(site);
  await writeFile(join(site, "index.html"), "page");
  await writeFile(join(root, "secret.txt"), "secret");
  for (const version of ["v2", "v10", "broken"]) await writeFile(join(work, version, "mix.wav"), "RIFFdata");
  await writeFile(join(work, "v10", "stems", "bass.wav"), "x");
  await writeFile(join(work, "v10", "score.mid"), "x");
  await writeFile(join(work, "v10", "version.json"), JSON.stringify({ note: "ten", sections: [{ name: "A", bar: 1 }] }));
  await writeFile(
    join(work, "v10", "lyrics.json"),
    JSON.stringify([
      { voice: "a", start: 0, end: 1, text: "ら" },
      { voice: "a", start: 1, end: 2, text: "うん", kind: "spoken" },
    ]),
  );
  await writeFile(join(work, "broken", "lyrics.json"), JSON.stringify([{ voice: "a", start: 0, end: 1, text: "ら", kind: "sung" }]));
  ({ url, close } = await serve(work, { port: 0, site }));
});
after(() => close());

test("the folder is the work: its name is the title, and folders with a mix are versions, highest name first", async () => {
  const { title, versions } = await (await get("api/work")).json();
  assert.equal(title, "Piece");
  assert.deepEqual(
    versions.map((v: { name: string; annotations: number }) => [v.name, v.annotations]),
    [["v10", 0], ["v2", 0], ["broken", 0]],
  );
  // A version's date is when its mix was written.
  assert.ok(Math.abs(Date.parse(versions[0].created) - Date.now()) < 60_000);
});

test("a version is described from whichever files it holds", async () => {
  const full = await (await get("api/versions/v10")).json();
  assert.deepEqual(
    [full.note, full.mix, full.score, full.video, full.tempo, full.stems, full.lyrics.length],
    ["ten", "mix.wav", "score.mid", null, null, [{ name: "bass", file: "stems/bass.wav" }], 2],
  );
  const bare = await (await get("api/versions/v2")).json();
  assert.deepEqual([bare.note, bare.sections, bare.score, bare.lyrics], ["", [], null, []]);
});

test("a lyric line is sung unless it says spoken; any other kind is refused with the line's number", async () => {
  const response = await get("api/versions/broken");
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /lyrics\.json line 1/);
});

test("annotations are saved in time order, trimmed, and counted", async () => {
  const late = { id: "b", lane: "mix", start: 0.5, end: 0.5, text: " later ", bars: "1.1" };
  const early = { id: "a", lane: "score:bass", start: 0, end: 0.4, text: "first", extra: 1 };
  assert.equal((await put("v2", [late, early])).status, 200);
  const saved = JSON.parse(await readFile(join(work, "v2", "annotations.json"), "utf8"));
  assert.deepEqual(saved.map((a: { id: string; text: string }) => [a.id, a.text]), [["a", "first"], ["b", "later"]]);
  assert.equal("extra" in saved[0], false);
  assert.equal((await (await get("api/work")).json()).versions[1].annotations, 2);
  assert.deepEqual((await (await get("api/versions/v2")).json()).annotations, saved);
});

test("a malformed annotation changes nothing", async () => {
  for (const bad of [{ id: "a", lane: "mix", start: 1, end: 0, text: "backwards" }, { id: "a", lane: "mix", start: 0, end: 1, text: " " }, "no"])
    assert.equal((await put("v10", [bad])).status, 400);
  await assert.rejects(readFile(join(work, "v10", "annotations.json")));
  assert.equal((await put("nope", [])).status, 404);
});

test("files serve byte ranges, and only from inside a version", async () => {
  const part = await get("files/v2/mix.wav", { Range: "bytes=4-7" });
  assert.deepEqual([part.status, await part.text(), part.headers.get("content-range")], [206, "data", "bytes 4-7/8"]);
  assert.equal((await get("files/v2/mix.wav", { Range: "bytes=8-" })).status, 416);
  assert.equal((await get("files/v2/%2e%2e%2f%2e%2e%2fsecret.txt")).status, 404);
  assert.equal((await get("files/..%2f..%2fsecret.txt/x")).status, 404);
  assert.equal((await get("api/versions/nope")).status, 404);
  assert.equal(await (await get("any/page")).text(), "page");
});

test("only this machine can reach the server", () => {
  assert.equal(new URL(url).hostname, "127.0.0.1");
});
