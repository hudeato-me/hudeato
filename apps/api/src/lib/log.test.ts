import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it, vi } from "vitest";
import { describeError, redactConsole, redactText, requestIdOf } from "./log";

const queryError = (value: string) =>
	new DrizzleQueryError(
		"insert into word (text) values (?)",
		[value],
		Object.assign(new Error(`UNIQUE constraint failed: ${value}`), {
			code: "SQLITE_CONSTRAINT",
		}),
	);

const fakeConsole = () => {
	const calls: unknown[][] = [];
	const write = (...args: unknown[]) => void calls.push(args);
	const target = { log: write, info: write, warn: write, error: write, debug: write };
	redactConsole(target);
	return { target, logged: () => JSON.stringify(calls) };
};

describe("describeError", () => {
	it("種類・コード・呼び出し位置だけを残し、引数やメッセージは残さない", () => {
		const summary = describeError(queryError("秘密の言葉"));

		expect(summary.errorName).toBe("DrizzleQueryError");
		expect(summary.cause?.errorCode).toBe("SQLITE_CONSTRAINT");
		expect(summary.stack?.length).toBeGreaterThan(0);
		expect(JSON.stringify(summary)).not.toContain("秘密の言葉");
	});

	it("呼び出し位置に見せかけた複数行の値も残さない", () => {
		const summary = describeError(queryError("\n    at 秘密の言葉 (a.ts:1:1)\n"));

		expect(JSON.stringify(summary)).not.toContain("秘密の言葉");
	});

	it("コードや種類の欄に値が入っていたら落とす", () => {
		const error = Object.assign(new Error("x"), {
			name: "user@example.com",
			code: "user@example.com",
		});

		expect(JSON.stringify(describeError(error))).not.toContain("example.com");
	});

	it("Error でない値は、型だけを残す", () => {
		expect(describeError("秘密の言葉")).toEqual({ errorName: "string" });
	});
});

describe("redactConsole", () => {
	it("ライブラリがそのまま渡す例外を、値の無い形にする", () => {
		const { target, logged } = fakeConsole();

		target.error("# SERVER_ERROR: ", queryError("秘密の言葉"));

		expect(logged()).toContain("DrizzleQueryError");
		expect(logged()).not.toContain("秘密の言葉");
	});

	it("better-auth の既定の出力は、後ろに並ぶ検索条件を落とす", () => {
		const { target, logged } = fakeConsole();

		target.error("ERROR [Better Auth]: Failed to query fallback join", {
			where: [{ value: "owner@example.com" }],
		});

		expect(logged()).toContain("Failed to query fallback join");
		expect(logged()).not.toContain("owner@");
	});

	it("文の中のメールアドレスと、クエリの引数を伏せる", () => {
		expect(redactText("user owner@example.com not found")).toBe("user [email] not found");
		expect(redactText("Failed query: select\nparams: 秘密の言葉")).toBe("[redacted]");
		expect(redactText('ERR, command was: ["set","auth:token"]')).toBe("[redacted]");
	});

	it("自分で組み立てたログは変えない", () => {
		const write = vi.fn();
		const target = { log: write, info: write, warn: write, error: write, debug: write };
		redactConsole(target);

		target.error({ event: "request.failed", status: 500 });

		expect(write).toHaveBeenCalledWith({ event: "request.failed", status: 500 });
	});
});

describe("requestIdOf", () => {
	it("cf-ray があれば使い、無ければ1件ごとに決まった番号を作る", () => {
		const fromEdge = new Request("http://localhost", { headers: { "cf-ray": "ray-1" } });
		const local = new Request("http://localhost");

		expect(requestIdOf(fromEdge)).toBe("ray-1");
		expect(requestIdOf(local)).toBe(requestIdOf(local));
		expect(requestIdOf(local)).not.toBe(requestIdOf(new Request("http://localhost")));
	});
});
