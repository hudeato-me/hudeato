import { Hono } from "hono";
import type { WordSetPresetsResponse } from "@hudeato/schema";
import { Bindings, WordsRouteVariables } from "../types";
import { getPresets } from "../modules/preset/service";

const presets = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()

	// 公開中のプリセット一覧を取得
	.get("/", async (c) => {
		const response: WordSetPresetsResponse = {
			presets: await getPresets(c.get("db")),
		};
		return c.json(response);
	});

export default presets;
