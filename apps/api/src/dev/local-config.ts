import * as path from "node:path";

// dev:local と seed:local が同じ場所・同じ相手を指すための設定。
export const readLocalConfig = () => {
	const port = Number(process.env.PORT || 8787);
	const dataDir = path.resolve(process.env.LOCAL_DATA_DIR || ".local");
	return {
		port,
		dataDir,
		databaseUrl: `file:${path.join(dataDir, "local.db")}`,
		webOrigin: process.env.WEB_ORIGIN || "http://localhost:3000",
	};
};
