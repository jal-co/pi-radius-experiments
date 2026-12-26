import assert from "node:assert/strict";
import { it } from "node:test";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { SubscriptionAccount, UsageWindow } from "../contract.ts";
import { isLimitRefusal, nextAccounts } from "../next-account.ts";
import { EXTRA_USAGE_OFF, EXTRA_USAGE_ON } from "../window-math.ts";

const NONE: ReadonlySet<string> = new Set();
const AT = { from: "full", model: "claude-opus-5", refused: NONE };

function limit(usedPercent: number, feature?: string): UsageWindow {
	return {
		limitName: feature ?? "Claude",
		meteredFeature: feature?.toLowerCase() ?? null,
		kind: "primary",
		usedPercent,
		durationSeconds: 18_000,
		resetsAt: null,
	};
}

function claude(name: string, windows: UsageWindow[] | null, more: Partial<SubscriptionAccount> = {}) {
	const usage = { plan: null, checkedAt: "", allowed: null, limitReached: null, details: [EXTRA_USAGE_OFF] };
	const account: SubscriptionAccount = {
		providerId: name as ProviderId,
		accountName: name,
		provider: "anthropic",
		usage: windows && { ...usage, windows },
		stale: false,
		error: null,
		creditsOff: true,
		...more,
	};
	return account;
}

const full = claude("full", [limit(100)]);

it("tells an account's limit from an overloaded service", () => {
	assert.ok(isLimitRefusal('429 {"type":"error","error":{"type":"rate_limit_error","message":"…"}}'));
	assert.ok(!isLimitRefusal('529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'));
	assert.ok(!isLimitRefusal("Request req_4291 failed"));
	assert.ok(!isLimitRefusal(undefined));
});

it("moves only to an account marked as having credits off, the emptiest first and an unread one last", () => {
	const unread = claude("unread", null);
	const half = claude("half", [limit(50)]);
	const fresh = claude("fresh", [limit(5)]);
	const unmarked = claude("unmarked", [limit(0)], { creditsOff: false });
	assert.deepEqual(nextAccounts([full, unread, half, unmarked, fresh], AT), ["fresh", "half", "unread"]);
});

it("never moves to an account that Anthropic says goes on for money, even by an old reading", () => {
	const paying = claude("paying", [limit(1)]);
	const usage = paying.usage && { ...paying.usage, details: [EXTRA_USAGE_ON] };
	assert.deepEqual(nextAccounts([full, { ...paying, usage }], AT), []);
	assert.deepEqual(nextAccounts([full, { ...paying, usage, stale: true }], AT), []);
});

it("passes over full and refused accounts, and leaves other providers alone", () => {
	const other = claude("other", [limit(10)]);
	assert.deepEqual(nextAccounts([full, claude("alsofull", [limit(100)])], AT), []);
	assert.deepEqual(nextAccounts([full, other], { ...AT, refused: new Set(["other"]) }), []);
	assert.deepEqual(nextAccounts([{ ...full, provider: "openai-codex" }, other], AT), []);
	assert.deepEqual(nextAccounts([other], { ...AT, from: "gone" }), []);
});

it("counts another model's limit only for that model", () => {
	const opusFull = claude("opusfull", [limit(10), limit(100, "Opus")]);
	assert.deepEqual(nextAccounts([full, opusFull], AT), []);
	assert.deepEqual(nextAccounts([full, opusFull], { ...AT, model: "claude-sonnet-5" }), ["opusfull"]);
});
