// Run from the repo root with the extracted Free Exercise DB exercises directory.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
const catalog = JSON.parse(readFileSync("public/exercise-guides/catalog.json", "utf8"));
const index = {};
const bytes = [];
let offset = 0;
for (const { name, photos } of Object.values(catalog)) {
  if (photos.length < 2) continue;
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  index[key] = photos.map(path => {
    const frame = execFileSync("cwebp", ["-quiet", "-resize", "240", "0", "-q", "72", "-m", "2", join(process.argv[2], path), "-o", "-"]);
    bytes.push(frame);
    const start = offset;
    offset += frame.length;
    return [start, frame.length];
  });
}
const out = "wear/app/src/main/assets/guides";
writeFileSync(out + ".bin", Buffer.concat(bytes));
writeFileSync(out + ".json", JSON.stringify(index));
console.log(Object.keys(index).length, "guides,", offset, "bytes");
