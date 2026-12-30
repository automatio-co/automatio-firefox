// Puts the add-on for Opera together: the panel of addon/ with the two files of this folder.
//     node opera/build.mjs          dist/opera/ and dist/automatio_sidebar_opera-<version>.zip
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist", "opera");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "addon"), out, { recursive: true });
for (const file of ["manifest.json", "background.js"]) cpSync(join(import.meta.dirname, file), join(out, file));
const zip = join(root, "dist", `automatio_sidebar_opera-${JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")).version}.zip`);
rmSync(zip, { force: true });
execFileSync("python3", ["-m", "zipfile", "-c", zip, "manifest.json", "background.js", "panel.html", "panel.css", "panel.js", "markdown.js", "icons"], { cwd: out });
console.log(zip);
