#!/usr/bin/env node
// Fails when an example README links to a file in this repository that does
// not exist, for example after code moves from src/actors.ts to src/index.ts.
//
// Checks two kinds of links in examples/*/README.md:
//   - https://github.com/rivet-dev/rivet/(tree|blob)/main/<path>
//   - relative links such as ./src/index.ts or ../shared/file.ts
//
// Usage: node scripts/docs/check-example-links.mjs

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const examplesDir = join(root, "examples");
const REPO_LINK = /^https:\/\/github\.com\/rivet-dev\/rivet\/(?:tree|blob)\/main\/(.+)$/;
const MD_LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;

const broken = [];
let checked = 0;

for (const name of readdirSync(examplesDir).sort()) {
	const readme = join(examplesDir, name, "README.md");
	if (!existsSync(readme)) continue;

	const lines = readFileSync(readme, "utf8").split("\n");
	lines.forEach((line, i) => {
		for (const match of line.matchAll(MD_LINK)) {
			const target = match[1].split("#")[0];
			if (!target) continue;

			let path;
			const repo = target.match(REPO_LINK);
			if (repo) {
				path = join(root, decodeURIComponent(repo[1]));
			} else if (/^\.{0,2}\//.test(target) && !target.startsWith("/")) {
				path = normalize(join(examplesDir, name, target));
			} else {
				continue; // external site or site-relative docs link
			}

			checked++;
			if (!existsSync(path)) {
				broken.push(`${relative(root, readme)}:${i + 1}  ${relative(root, path)}`);
			}
		}
	});
}

if (broken.length > 0) {
	console.error(`Broken links in example READMEs (${broken.length} of ${checked}):`);
	for (const b of broken) console.error(`  ${b}`);
	process.exit(1);
}
console.log(`All ${checked} repository links in example READMEs resolve.`);
