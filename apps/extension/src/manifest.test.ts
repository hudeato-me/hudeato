import { describe, expect, it } from "vitest";
import { createManifest } from "../scripts/manifest.mjs";

describe("createManifest", () => {
	const manifest = createManifest({
		version: "1.0.0",
		webOrigin: "http://localhost:3000",
		apiOrigin: "http://localhost:8787",
	});

	it("権限は最小限で、全サイトは利用者が許可したときだけ", () => {
		expect(manifest.permissions).toEqual([
			"activeTab",
			"contextMenus",
			"storage",
			"scripting",
		]);
		// ポートは一致パターンに書けないので、重ならないようにまとめる
		expect(manifest.host_permissions).toEqual(["http://localhost/*"]);
		expect(manifest.optional_host_permissions).toEqual([
			"http://*/*",
			"https://*/*",
		]);
	});

	it("ページから触れるものを公開しない", () => {
		expect(manifest).not.toHaveProperty("web_accessible_resources");
		expect(manifest).not.toHaveProperty("externally_connectable");
		expect(manifest).not.toHaveProperty("content_scripts");
	});
});
