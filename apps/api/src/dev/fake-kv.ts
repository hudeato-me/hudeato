import type { KVNamespace } from "@cloudflare/workers-types";

// ローカル開発用の Workers KV。メモリ上に持ち、プロセスを止めると消える。

type Entry = { value: string; expiresAt: number | null };

type GetType = "text" | "json" | "arrayBuffer" | "stream";

export const createMemoryKv = (): KVNamespace => {
	const store = new Map<string, Entry>();

	const read = (key: string): string | null => {
		const entry = store.get(key);
		if (!entry) return null;
		if (entry.expiresAt != null && Date.now() >= entry.expiresAt) {
			store.delete(key);
			return null;
		}
		return entry.value;
	};

	const kv = {
		get: async (key: string, options?: GetType | { type?: GetType }) => {
			const value = read(key);
			if (value == null) return null;
			const type = typeof options === "string" ? options : options?.type;
			if (type === "json") return JSON.parse(value);
			if (type === "arrayBuffer") return new TextEncoder().encode(value).buffer;
			if (type === "stream") return new Blob([value]).stream();
			return value;
		},
		put: async (
			key: string,
			value: string,
			options?: { expiration?: number; expirationTtl?: number },
		) => {
			const expiresAt = options?.expirationTtl
				? Date.now() + options.expirationTtl * 1000
				: options?.expiration
					? options.expiration * 1000
					: null;
			store.set(key, { value, expiresAt });
		},
		delete: async (key: string) => {
			store.delete(key);
		},
		list: async ({ prefix = "" }: { prefix?: string } = {}) => ({
			keys: [...store.keys()]
				.filter((name) => name.startsWith(prefix) && read(name) != null)
				.sort()
				.map((name) => ({ name })),
			list_complete: true,
		}),
	};
	return kv as unknown as KVNamespace;
};
