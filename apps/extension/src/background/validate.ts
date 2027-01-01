import { z } from "zod";
import type { ContentMessage, SlipCommand } from "../lib/messages";

// ページ側から届くメッセージの検証。ページの描画プロセスは信用しない。

// 本文や文脈が際限なく大きくならないようにする
const CaptureSchema = z.object({
	text: z.string().min(1).max(2000),
	sentence: z.string().max(1000).nullable(),
});

const RectSchema = z.object({
	left: z.number().finite(),
	top: z.number().finite(),
	width: z.number().finite(),
	height: z.number().finite(),
});

const ContentMessageSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("collect"),
		capture: CaptureSchema,
		anchor: RectSchema.nullable(),
		renderHere: z.boolean(),
	}),
	z.object({
		type: z.literal("disableSite"),
		site: z.string().min(1).max(253),
	}),
]) satisfies z.ZodType<ContentMessage>;

const SlipCommandSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("attach"), jobId: z.string().min(1).max(64) }),
	z.object({ type: z.literal("start"), capture: CaptureSchema }),
	z.object({ type: z.literal("undo") }),
	z.object({ type: z.literal("recollect") }),
	z.object({ type: z.literal("switchSet"), setId: z.string().min(1).max(64) }),
	z.object({ type: z.literal("retry") }),
	z.object({ type: z.literal("rewrite") }),
	z.object({ type: z.literal("login") }),
	z.object({
		type: z.literal("openWeb"),
		page: z.enum(["home", "word", "plans"]),
	}),
	z.object({ type: z.literal("close") }),
]) satisfies z.ZodType<SlipCommand>;

export const parseContentMessage = (value: unknown): ContentMessage | null => {
	const parsed = ContentMessageSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
};

export const parseSlipCommand = (value: unknown): SlipCommand | null => {
	const parsed = SlipCommandSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
};

/** 自分の拡張機能が送ったメッセージかどうか。 */
export const isOwnSender = (sender: { id?: string }): boolean =>
	sender.id === chrome.runtime.id;
