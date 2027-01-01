import { execSync } from "node:child_process";
import { API_ENV } from "./env";

// webServer の起動後に、ログインして使うデータを入れる。
export default function globalSetup() {
	execSync("pnpm --filter api seed:local", {
		env: { ...process.env, ...API_ENV },
		stdio: "inherit",
	});
}
