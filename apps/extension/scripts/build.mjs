// 拡張機能を dist/ に組み立てる。--watch で変更を追う。
import * as esbuild from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createManifest } from "./manifest.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fromRoot = (...parts) => path.join(root, ...parts);

const DEFAULT_WEB_ORIGIN = "https://hudeato.me";

const originOf = (name, value) => {
	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`${name} が URL ではありません: ${value}`);
	}
	const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
		throw new Error(`${name} は https にしてください（localhost を除く）: ${value}`);
	}
	return url.origin;
};

export const readBuildOptions = (env = process.env) => {
	const webOrigin = originOf(
		"HUDEATO_WEB_ORIGIN",
		env.HUDEATO_WEB_ORIGIN || DEFAULT_WEB_ORIGIN,
	);
	return {
		webOrigin,
		// 公開環境では web と API が同じオリジン
		apiOrigin: originOf("HUDEATO_API_ORIGIN", env.HUDEATO_API_ORIGIN || webOrigin),
		outDir: path.resolve(root, env.HUDEATO_OUT_DIR || "dist"),
		openShadow: env.HUDEATO_OPEN_SHADOW === "1",
		grantAllSites: env.HUDEATO_GRANT_ALL_SITES === "1",
	};
};

// 色・角丸・書体は web のトークンを唯一の正にして、そのまま取り込む
const readThemeTokens = async () => {
	const css = await readFile(fromRoot("../web/src/styles/app.css"), "utf8");
	const block = /@theme static \{([\s\S]*?)\n\}/u.exec(css)?.[1];
	if (!block?.includes("--color-ink:")) {
		throw new Error("web の styles/app.css からトークンを読めませんでした");
	}
	return block
		.replace(/\/\*[\s\S]*?\*\//gu, "")
		.replace(/\s+/gu, " ")
		.trim();
};

// アプリのアイコンの「墨の一画」
const readInkPath = async () => {
	const svg = await readFile(fromRoot("../mobile/assets/icon.svg"), "utf8");
	const d = /<path[^>]*\sd="([^"]+)"/u.exec(svg)?.[1];
	if (!d) throw new Error("墨の一画の形を読めませんでした");
	return d;
};

export const build = async (options, { watch = false } = {}) => {
	const { webOrigin, apiOrigin, outDir, openShadow, grantAllSites } = options;
	const { version } = JSON.parse(await readFile(fromRoot("package.json"), "utf8"));
	const tokens = await readThemeTokens();

	await rm(outDir, { recursive: true, force: true });
	await mkdir(outDir, { recursive: true });

	const shared = {
		absWorkingDir: root,
		bundle: true,
		target: "chrome116",
		minify: !watch,
		sourcemap: watch ? "inline" : false,
		legalComments: "none",
		charset: "utf8",
		logLevel: "info",
		define: {
			__WEB_ORIGIN__: JSON.stringify(webOrigin),
			__API_ORIGIN__: JSON.stringify(apiOrigin),
			__THEME_TOKENS__: JSON.stringify(tokens),
			__INK_PATH__: JSON.stringify(await readInkPath()),
			__OPEN_SHADOW__: JSON.stringify(openShadow),
		},
	};

	const configs = [
		{
			...shared,
			format: "esm",
			outdir: outDir,
			entryPoints: {
				background: "src/background/index.ts",
				popup: "src/popup/popup.ts",
				options: "src/options/options.ts",
			},
		},
		// ページに差し込むスクリプトは module にできない
		{
			...shared,
			format: "iife",
			outfile: path.join(outDir, "content.js"),
			entryPoints: ["src/content/index.ts"],
		},
	];

	await Promise.all([
		cp(fromRoot("src/popup/popup.html"), path.join(outDir, "popup.html")),
		cp(fromRoot("src/options/options.html"), path.join(outDir, "options.html")),
		cp(fromRoot("src/pages.css"), path.join(outDir, "pages.css")),
		cp(fromRoot("icons"), path.join(outDir, "icons"), { recursive: true }),
		writeFile(path.join(outDir, "tokens.css"), `:root{${tokens}}\n`),
		writeFile(
			path.join(outDir, "manifest.json"),
			`${JSON.stringify(
				createManifest({ version, webOrigin, apiOrigin, grantAllSites }),
				null,
				"\t",
			)}\n`,
		),
	]);

	if (watch) {
		const contexts = await Promise.all(configs.map((c) => esbuild.context(c)));
		await Promise.all(contexts.map((context) => context.watch()));
	} else {
		await Promise.all(configs.map((c) => esbuild.build(c)));
	}
	return { version };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const options = readBuildOptions();
	await build(options, { watch: process.argv.includes("--watch") });
	console.log(`接続先: web ${options.webOrigin} / API ${options.apiOrigin}`);
}
