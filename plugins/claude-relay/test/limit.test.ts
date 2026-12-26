import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf, NO_TIME } from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { limitedUntil, paysPastLimit } from "../limit.ts";
import { checkDue, standing, unseen } from "../standing.ts";

const NOW = Date.parse("2026-01-05T10:00:00Z");
const HOUR = 3_600_000;
const RATE_LIMITED = JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "Slow down" } });
const headers = (told: Record<string, string>) =>
	new Headers(Object.entries(told).map(([name, value]) => [`anthropic-ratelimit-unified-${name}`, value]));

describe("a refused request", () => {
	it("is at the plan's limit until the time Anthropic tells", () => {
		const reset = String((NOW + 3 * HOUR) / 1000);
		assert.equal(limitedUntil(429, headers({ status: "rejected", reset }), RATE_LIMITED, NOW), NOW + 3 * HOUR);
		const said = `{"error":{"message":"Claude AI usage limit reached|${(NOW + HOUR) / 1000}"}}`;
		assert.equal(limitedUntil(429, new Headers(), said, NOW), NOW + HOUR);
	});

	it("is no limit for a 429 alone, however long it says to wait", () => {
		assert.equal(limitedUntil(429, new Headers({ "retry-after": "9000" }), RATE_LIMITED, NOW), undefined);
		assert.equal(limitedUntil(429, headers({ status: "allowed_warning" }), RATE_LIMITED, NOW), undefined);
		assert.equal(limitedUntil(529, new Headers(), "overloaded", NOW), undefined);
	});

	it("is passed over for minutes without a time, and never for longer than a week and a day", () => {
		assert.equal(limitedUntil(429, headers({ status: "rejected" }), "", NOW), NOW + 5 * 60_000);
		const past = headers({ status: "rejected", reset: "1" });
		assert.equal(limitedUntil(429, past, "", NOW), NOW + 5 * 60_000);
		const far = headers({ status: "rejected", reset: String((NOW + 9000 * HOUR) / 1000) });
		assert.equal(limitedUntil(429, far, "", NOW), NOW + 8 * 24 * HOUR);
	});
});

it("an answer tells of extra usage only where it is allowed", () => {
	assert.equal(paysPastLimit(headers({ "overage-status": "allowed" })), true);
	assert.equal(paysPastLimit(headers({ "overage-status": "allowed_warning" })), true);
	assert.equal(paysPastLimit(headers({ "overage-status": "rejected" })), false);
	assert.equal(paysPastLimit(new Headers()), false);
});

describe("an account", () => {
	const known = {
		...unseen("a" as ProviderId),
		extraUsage: "off" as const,
		checkedAt: epochOf(NOW),
		triedAt: epochOf(NOW),
	};

	it("answers only while Anthropic says that extra usage is off", () => {
		assert.equal(standing(known, NOW), "ready");
		assert.equal(standing({ ...known, extraUsage: "on" }, NOW), "paid");
		assert.equal(standing({ ...known, extraUsage: "unknown" }, NOW), "unconfirmed");
		assert.equal(standing(known, NOW + 25 * HOUR), "unconfirmed");
	});

	it("comes back by itself at its reset", () => {
		const limited = { ...known, exhaustedUntil: epochOf(NOW + HOUR) };
		assert.equal(standing(limited, NOW), "limited");
		assert.equal(standing(limited, NOW + HOUR), "ready");
	});

	it("has its extra usage read again now and then, not at each request", () => {
		assert.equal(checkDue({ ...known, checkedAt: NO_TIME, triedAt: NO_TIME, extraUsage: "unknown" }, NOW), true);
		assert.equal(checkDue(known, NOW + 20 * 60_000), false);
		assert.equal(checkDue(known, NOW + 31 * 60_000), true);
		assert.equal(checkDue({ ...known, extraUsage: "on" }, NOW + 60_000), false);
		assert.equal(checkDue({ ...known, extraUsage: "on" }, NOW + 6 * 60_000), true);
	});
});
