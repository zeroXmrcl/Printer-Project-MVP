import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { insertMedia, openDatabase, upsertJob } from "@printcast/db";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "printcast-media-route-"));
process.env.PRINTCAST_DATA = data;

const db = openDatabase(path.join(data, "printcast.db"));
upsertJob(db, {
  id: "job_svg",
  filename: "part.3mf",
  openedAt: 1,
  closedAt: 2,
  result: "FINISH",
  lastPercent: 100,
  lastLayer: 1,
  lastTotalLayers: 1,
});
insertMedia(db, "job_svg", "timelapse", "job_svg/clip.svg", 2);
insertMedia(db, "job_svg", "timelapse", "job_svg/clip.jpg", 3);
fs.mkdirSync(path.join(data, "media", "job_svg"), { recursive: true });
fs.writeFileSync(
  path.join(data, "media", "job_svg", "clip.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#111"/></svg>`,
);
fs.writeFileSync(path.join(data, "media", "job_svg", "clip.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

test("Serve SVG media as sandboxed", async () => {
  const { GET } = await import("../app/api/media/[...path]/route");
  const svg = await GET(new Request("http://127.0.0.1/api/media/job_svg/clip.svg"), {
    params: Promise.resolve({ path: ["job_svg", "clip.svg"] }),
  });
  assert.equal(svg.status, 200);
  assert.equal(svg.headers.get("content-type"), "image/svg+xml");
  assert.equal(
    svg.headers.get("content-security-policy"),
    "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  );
  assert.equal(svg.headers.get("x-content-type-options"), "nosniff");

  const jpeg = await GET(new Request("http://127.0.0.1/api/media/job_svg/clip.jpg"), {
    params: Promise.resolve({ path: ["job_svg", "clip.jpg"] }),
  });
  assert.equal(jpeg.status, 200);
  assert.equal(jpeg.headers.get("content-type"), "image/jpeg");
  assert.equal(jpeg.headers.get("content-security-policy"), null);

  const { NextRequest } = await import("next/server");
  const { middleware } = await import("../middleware");
  const served = middleware(new NextRequest("http://127.0.0.1/api/media/job_svg/clip.svg"));
  assert.equal(
    served.headers.get("content-security-policy"),
    "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  );
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
});
