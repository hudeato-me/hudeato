import type { R2Bucket } from "@cloudflare/workers-types";
import type { Bindings } from "../../types/bindings";
import type { Db } from "../../types/words-route-type";
import { cancelSubscriptionForUser } from "../billing/service";
import { userObjectPrefix } from "../upload/service";

export type BeforeDeleteUserContext = {
	userId: string;
	env: Bindings;
	db: Db;
};

export type BeforeDeleteUserHook = (
	context: BeforeDeleteUserContext,
) => Promise<void>;

// アカウントを消す前に、DB の外に残るもの（契約など）を片付ける処理をここに並べる。
// どれかが失敗すると削除全体を中止し、何も消さない。
export const beforeDeleteHooks: BeforeDeleteUserHook[] = [
	// 解約できないまま消すと請求だけが残る
	({ userId, env, db }) => cancelSubscriptionForUser({ env, db }, userId),
];

export const runBeforeDeleteHooks = async (
	context: BeforeDeleteUserContext,
): Promise<void> => {
	for (const hook of beforeDeleteHooks) {
		await hook(context);
	}
};

export const deleteUserImages = async (
	bucket: R2Bucket,
	userId: string,
): Promise<void> => {
	const prefix = userObjectPrefix(userId);
	// 消した分は次の一覧に出ないので、カーソルを使わず先頭から取り直す
	let hasMore = true;
	while (hasMore) {
		const page = await bucket.list({ prefix });
		if (page.objects.length > 0) {
			await bucket.delete(page.objects.map((object) => object.key));
		}
		hasMore = page.truncated;
	}
};

// DB の行はユーザーの削除に連動して消える。ここでは連動しないものを先に片付ける。
export const prepareAccountDeletion = async (
	context: BeforeDeleteUserContext,
): Promise<void> => {
	await runBeforeDeleteHooks(context);
	await deleteUserImages(context.env.IMAGES_BUCKET, context.userId);
};
