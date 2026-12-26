// Separate AGPL browser program, deliberately outside the Next.js module graph.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/gym", { recursive: true });
execFileSync("tar", ["-xzf", "vendor/gym/client.tar.gz", "-C", "public/gym"]);
for (const file of ["source.html", "source.tar.gz", "license.txt", "notices.txt"]) {
  copyFileSync("vendor/gym/" + file, "public/gym/" + file);
}
