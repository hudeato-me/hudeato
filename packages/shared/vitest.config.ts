import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// build が出す dist のテストは走らせない
		include: ["src/**/*.test.ts"],
	},
});
