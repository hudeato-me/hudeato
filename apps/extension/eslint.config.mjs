// 共有 ESLint 設定(@hudeato/config)を再エクスポートする。ビルド用スクリプトは Node で動く。
import shared from "@hudeato/config/eslint.config.js";

export default [
	...shared,
	{ ignores: ["release"] },
	{
		files: ["scripts/**/*.mjs"],
		languageOptions: {
			globals: {
				process: "readonly",
				console: "readonly",
				URL: "readonly",
				Buffer: "readonly",
			},
		},
	},
];
