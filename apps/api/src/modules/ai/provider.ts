import type { Bindings } from "../../types";
import {
	DEFAULT_CLAUDE_COMPLETION_MODEL,
	createClaudeClient,
	createClaudeGenerator,
} from "./claude";
import type { MeaningGenerator } from "./generator";
import { createWorkersAiGenerator } from "./workers-ai";

// 意味の生成元を選ぶ。Claude API の鍵がある環境だけ Claude を使い、
// それ以外は Workers AI（埋め込みはどちらの場合も Workers AI）。
export const createMeaningGenerator = (env: Bindings): MeaningGenerator => {
	const apiKey = env.ANTHROPIC_API_KEY?.trim();
	if (!apiKey) return createWorkersAiGenerator(env.AI);
	return createClaudeGenerator(
		createClaudeClient(apiKey),
		env.ANTHROPIC_COMPLETION_MODEL?.trim() || DEFAULT_CLAUDE_COMPLETION_MODEL,
	);
};
