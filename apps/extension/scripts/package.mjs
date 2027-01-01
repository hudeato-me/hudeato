// ストアに提出する zip を release/ に作る。
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, readBuildOptions } from "./build.mjs";
import { zipDirectory } from "./zip.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.join(root, "release");

// 検証用の指定は、提出するものには持ち込まない
const options = {
	...readBuildOptions(),
	openShadow: false,
	grantAllSites: false,
};
if (
	[options.webOrigin, options.apiOrigin].some((o) => !o.startsWith("https://"))
) {
	throw new Error("提出用の zip は、https の接続先で作ってください");
}

const { version } = await build(options);
await mkdir(releaseDir, { recursive: true });
const file = path.join(releaseDir, `hudeato-extension-${version}.zip`);
await writeFile(file, await zipDirectory(options.outDir));
console.log(`${file}（接続先: ${options.webOrigin}）`);
