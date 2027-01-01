import config from "@hudeato/config/eslint.config.js";

export default [
	...config,
	{
		ignores: ["test-results", "playwright-report", ".data"],
	},
];
