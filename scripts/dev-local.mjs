// 外部サービスなしの API（dev:local）と web を同時に起動する。
// どちらかが終わったら、もう一方も止める。
import { spawn, spawnSync } from "node:child_process";

const apiPort = process.env.API_PORT || "8787";
const webPort = process.env.WEB_PORT || "3000";
const isWindows = process.platform === "win32";

const run = (args, env) =>
	spawn("pnpm", args, {
		// 別のプロセスグループから端末を読むと止まるため、入力は渡さない
		stdio: ["ignore", "inherit", "inherit"],
		env: { ...process.env, ...env },
		shell: isWindows,
		// 子プロセスが起動したものまで、まとめて止められるようにする
		detached: !isWindows,
	});

const children = [
	run(["--filter", "api", "dev:local"], {
		PORT: apiPort,
		WEB_ORIGIN: `http://localhost:${webPort}`,
	}),
	run(
		["--filter", "web", "dev", "--port", webPort, "--strictPort"],
		// 既定のポートなら指定しない（実機から開くとき、接続先がホスト名に追従する）
		apiPort === "8787" ? {} : { VITE_API_URL: `http://localhost:${apiPort}` },
	),
];

let stopping = false;
const stop = () => {
	if (stopping) return;
	stopping = true;
	for (const child of children) {
		if (child.exitCode !== null) continue;
		if (isWindows) {
			spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
			continue;
		}
		try {
			process.kill(-child.pid, "SIGTERM");
		} catch {
			// すでに終了している
		}
	}
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);
for (const child of children) {
	child.on("exit", (code) => {
		if (!stopping) process.exitCode = code ?? 1;
		stop();
	});
}
