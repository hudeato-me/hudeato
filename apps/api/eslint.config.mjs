import config from "@hudeato/config/eslint.config.js";

// 共有 ESLint 設定に、API 固有の無視対象(生成物)を追加する
export default [
	...config,
	{
		ignores: [
			"dist",
			"node_modules",
			".wrangler",
			"worker-configuration.d.ts",
			"migrations",
		],
	},
	// ログは利用者の値を落とす lib/log を通す
	{
		files: ["src/**/*.ts"],
		ignores: ["src/lib/log.ts", "src/dev/**", "src/test/**", "src/**/*.test.ts"],
		rules: { "no-console": "error" },
	},
];
