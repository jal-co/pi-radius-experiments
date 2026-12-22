// One request through the pool, with a stand-in for the command: which accounts it goes to, and when it stops.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Api, Model } from "@earendil-works/pi-roam/v1";
import { type AssistantMessage, type AssistantMessageEvent, normalizeContext } from "@earendil-works/pi-roam/v1/worker";
import type { UpstreamFailure } from "../cli/claude-cli.ts";
import { accountFailure, type Block, type Lease, QUOTA_RETRY_MS, redact, routed, type Source } from "../router.ts";

const MODEL = { id: "claude-haiku-5-5", api: "claude-pool-stream-json", provider: "claude-pool" } as Model<Api>;
const context = normalizeContext({ messages: [{ role: "user", content: "hi", timestamp: 0 }] });

/** How the stand-in answers for a token: an answer, a failure before any output, or one after some. */
type Behaviour =
	| { readonly kind: "answer" }
	| { readonly kind: "fail"; readonly message: string; readonly failure?: UpstreamFailure; readonly after?: boolean };

function message(content: AssistantMessage["content"] = [], more: Partial<AssistantMessage> = {}): AssistantMessage {
	return {
		role: "assistant",
		api: MODEL.api,
		provider: MODEL.provider,
		model: MODEL.id,
		content,
		timestamp: 0,
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: "stop",
		...more,
	};
}

/** A pool of `accounts` in order, whose tokens behave as `behaviours` says, recording what happens. */
function world(accounts: readonly string[], behaviours: Record<string, Behaviour>) {
	const leased: string[] = [];
	const blocked: [string, Block][] = [];
	const usage: string[] = [];
	const pool = {
		lease: async (_session: string, excluded: readonly string[]): Promise<Lease | { none: string }> => {
			const next = accounts.find((id) => !excluded.includes(id));
			if (next === undefined) return { none: `none of ${accounts.join(", ")}` };
			leased.push(next);
			return { account: next, token: `sk-ant-oat01-${next}`, fingerprint: next.padEnd(64, "0") };
		},
		blocked: async (lease: Lease, block: Block) => {
			blocked.push([lease.account, block]);
		},
		usage: (account: string) => {
			usage.push(account);
		},
	};
	const source: Source = (_model, _context, options) =>
		(async function* () {
			const token = options.env?.CLAUDE_CODE_OAUTH_TOKEN ?? "";
			const account = token.replace("sk-ant-oat01-", "");
			const behaviour = behaviours[account] ?? { kind: "answer" };
			options.onRateLimit?.({ status: "allowed" });
			yield { type: "start", partial: message() } satisfies AssistantMessageEvent;
			if (behaviour.kind === "answer") {
				const done = message([{ type: "text", text: `from ${account}` }]);
				yield { type: "text_start", contentIndex: 0, partial: done };
				yield { type: "done", reason: "stop", message: done };
				return;
			}
			const partial = message(behaviour.after ? [{ type: "text", text: "half" }] : []);
			if (behaviour.after) yield { type: "text_start", contentIndex: 0, partial };
			if (behaviour.failure) options.onFailure?.(behaviour.failure);
			yield {
				type: "error",
				reason: "error",
				error: { ...partial, stopReason: "error", errorMessage: `${behaviour.message} (${token})` },
			};
		})();
	const ask = async () => {
		const events: AssistantMessageEvent[] = [];
		for await (const event of routed(pool, source, MODEL, context, { sessionId: "s" })) events.push(event);
		return events;
	};
	return { ask, leased, blocked, usage };
}

const last = (events: AssistantMessageEvent[]) => events.at(-1)!;
const text = (event: AssistantMessageEvent) =>
	event.type === "done"
		? event.message.content.map((block) => (block.type === "text" ? block.text : "")).join("")
		: event.type === "error"
			? (event.error.errorMessage ?? "")
			: "";

describe("a request through the pool", () => {
	it("goes to the next account when one's limit is reached, and sets it aside until its reset", async () => {
		const reset = Math.round(Date.now() / 1000) + 3600;
		const w = world(["a", "b"], {
			a: {
				kind: "fail",
				message: "Claude Code API error: You've hit your limit",
				failure: { rateLimit: { status: "rejected", resetsAt: reset } },
			},
		});
		const events = await w.ask();
		assert.equal(text(last(events)), "from b");
		assert.deepEqual(w.leased, ["a", "b"]);
		assert.deepEqual(w.blocked, [["a", { reason: "quota", until: reset * 1000 }]]);
		assert.equal(events.filter(({ type }) => type === "start").length, 1, "one answer, one start");
		assert.deepEqual(w.usage, ["a", "b"]);
	});

	it("goes on past a refused token, which stays aside until it changes", async () => {
		const w = world(["a", "b"], {
			a: { kind: "fail", message: "Incomplete Claude Code upstream response (status 401)" },
		});
		assert.equal(text(last(await w.ask())), "from b");
		assert.deepEqual(w.blocked, [["a", { reason: "auth", until: Number.MAX_SAFE_INTEGER }]]);
	});

	it("says so when every account was tried, with no token in what it says", async () => {
		const failure = { status: 429 };
		const w = world(["a", "b"], {
			a: { kind: "fail", message: "Claude Code upstream: rate_limit_error", failure },
			b: { kind: "fail", message: "Claude Code upstream: rate_limit_error", failure },
		});
		const events = await w.ask();
		assert.equal(last(events).type, "error");
		assert.equal(text(last(events)), "none of a, b");
		assert.deepEqual(w.leased, ["a", "b"]);
		assert.ok(!JSON.stringify(events).includes("sk-ant-"));
	});

	it("never goes to another account after part of the answer came", async () => {
		const w = world(["a", "b"], {
			a: {
				kind: "fail",
				message: "Claude Code API error: You've hit your limit",
				failure: { status: 429 },
				after: true,
			},
		});
		const events = await w.ask();
		assert.deepEqual(w.leased, ["a"]);
		assert.match(text(last(events)), /stopped after part of the answer/);
		assert.ok(!JSON.stringify(events).includes("sk-ant-"));
	});

	it("stops at a failure that isn't the account's, its token out of the words", async () => {
		const w = world(["a", "b"], { a: { kind: "fail", message: "Claude Code upstream server error (status 529)" } });
		const events = await w.ask();
		assert.deepEqual([w.leased, w.blocked], [["a"], []]);
		assert.equal(text(last(events)), "Claude Code upstream server error (status 529) ([redacted])");
	});
});

describe("whose failure it was", () => {
	const NOW = 1_000_000;
	it("reads a reset from the reading, the headers, retry-after, or waits a minute", () => {
		assert.deepEqual(accountFailure("x", { status: 429, unifiedReset: 2_000 }, NOW), {
			reason: "quota",
			until: 2_000_000,
		});
		assert.deepEqual(accountFailure("x", { status: 429, retryAfter: 30 }, NOW), {
			reason: "quota",
			until: NOW + 30_000,
		});
		assert.deepEqual(accountFailure("x", { unifiedStatus: "rejected" }, NOW), {
			reason: "quota",
			until: NOW + QUOTA_RETRY_MS,
		});
		// A reset already past is no reset.
		assert.deepEqual(accountFailure("x", { status: 429, unifiedReset: 10 }, NOW), {
			reason: "quota",
			until: NOW + QUOTA_RETRY_MS,
		});
	});

	it("knows Claude Code's own words for both, and nothing else", () => {
		assert.equal(accountFailure("Claude Code API error: You've hit your limit · resets 3pm")?.reason, "quota");
		assert.equal(accountFailure("Claude Code API error: Failed to authenticate. API Error: 401")?.reason, "auth");
		assert.equal(accountFailure("Claude Code upstream server error (status 529)"), undefined);
		assert.equal(accountFailure("Claude Code billing: this request was charged to Claude usage credits"), undefined);
		assert.equal(accountFailure("context_length_exceeded: prompt is too long"), undefined);
	});

	it("takes tokens out of words", () => {
		assert.equal(redact("a tok-1 and sk-ant-oat01-abc_DEF-9", ["tok-1"]), "a [redacted] and [redacted]");
	});
});
