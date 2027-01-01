import type { R2Bucket } from "@cloudflare/workers-types";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import * as path from "node:path";

// ローカル開発用の R2。オブジェクトをディスクに置く。
// キーはリクエストのパス由来なので、そのままファイル名にせずハッシュにする
// （"../" を含むキーでディレクトリの外へ出られないように）。

interface ObjectMeta {
	key: string;
	size: number;
	httpMetadata?: { contentType?: string };
	customMetadata?: Record<string, string>;
}

type PutValue = ArrayBuffer | ArrayBufferView | string | Blob | ReadableStream;

const toBuffer = async (value: PutValue): Promise<Buffer> => {
	if (typeof value === "string") return Buffer.from(value);
	return Buffer.from(await new Response(value as BodyInit).arrayBuffer());
};

export const createDiskR2 = (directory: string): R2Bucket => {
	const pathsFor = (key: string) => {
		const name = createHash("sha256").update(key).digest("hex");
		return {
			body: path.join(directory, `${name}.bin`),
			meta: path.join(directory, `${name}.json`),
		};
	};

	const readMeta = async (file: string): Promise<ObjectMeta | null> => {
		try {
			return JSON.parse(await readFile(file, "utf8")) as ObjectMeta;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	};

	const bucket = {
		put: async (
			key: string,
			value: PutValue,
			options?: Pick<ObjectMeta, "httpMetadata" | "customMetadata">,
		) => {
			const buffer = await toBuffer(value);
			const meta: ObjectMeta = {
				key,
				size: buffer.byteLength,
				httpMetadata: options?.httpMetadata,
				customMetadata: options?.customMetadata,
			};
			const files = pathsFor(key);
			await mkdir(directory, { recursive: true });
			await writeFile(files.body, buffer);
			await writeFile(files.meta, JSON.stringify(meta));
			return meta;
		},
		head: async (key: string) => readMeta(pathsFor(key).meta),
		get: async (key: string) => {
			const files = pathsFor(key);
			const meta = await readMeta(files.meta);
			if (!meta) return null;
			const blob = new Blob([new Uint8Array(await readFile(files.body))]);
			return {
				...meta,
				body: blob.stream(),
				arrayBuffer: () => blob.arrayBuffer(),
				text: () => blob.text(),
			};
		},
		delete: async (keys: string | string[]) => {
			for (const key of [keys].flat()) {
				const files = pathsFor(key);
				await rm(files.body, { force: true });
				await rm(files.meta, { force: true });
			}
		},
		list: async ({
			prefix = "",
			limit = 1000,
			cursor,
		}: { prefix?: string; limit?: number; cursor?: string } = {}) => {
			const names = await readdir(directory).catch(() => [] as string[]);
			const all: ObjectMeta[] = [];
			for (const name of names.filter((n) => n.endsWith(".json"))) {
				const meta = await readMeta(path.join(directory, name));
				if (meta?.key.startsWith(prefix)) all.push(meta);
			}
			all.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
			const rest = cursor ? all.filter((o) => o.key > cursor) : all;
			const objects = rest.slice(0, limit);
			return rest.length > objects.length
				? { objects, truncated: true, cursor: objects.at(-1)!.key }
				: { objects, truncated: false };
		},
	};
	return bucket as unknown as R2Bucket;
};
