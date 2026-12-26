// Requests through pi-ai's own Anthropic code, answered by a stand-in for Anthropic.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isRetryableAssistantError, loadProvider, normalizeContext } from "@earendil-works/pi-roam/v1/worker";
import { ACCOUNT_ENV, REFUSAL_ENV, RELAY_ENV } from "../own.ts";
import { type Reports, relayed } from "../requests.ts";

const LIMIT = { status: 429, headers: { "anthropic-ratelimit-unified-status": "rejected", "retry-after": "9000" } };
const error = (message: string, init: ResponseInit) =>
	Response.json({ type: "error", error: { type: "rate_limit_error", message } }, init);

async function ask(response: () => Response, reports: Partial<Reports> = {}, env?: Record<string, string>) {
	const told: string[] = [];
	const sent: Headers[] = [];
	const anthropic = (await loadProvider("anthropic"))!;
	const provider = relayed(anthropic, {
		limited: async (relay, account) => {
			told.push(`${relay} ${account} limited`);
			return true;
		},
		pays: async (relay, account) => {
			told.push(`${relay} ${account} pays`);
		},
		...reports,
	});
	const model = anthropic.getModels()[0]!;
	const stream = provider.streamSimple(
		model,
		normalizeContext({ messages: [{ role: "user", content: "hi", timestamp: 0 }] }),
		{
			apiKey: "sk-ant-oat-fake",
			env: env ?? { [RELAY_ENV]: "relay", [ACCOUNT_ENV]: "one" },
			fetch: async (_input, init) => {
				sent.push(new Headers(init?.headers));
				return response();
			},
		},
	);
	return { message: await stream.result(), told, sent };
}

describe("a request", () => {
	it("at the plan's limit is reported and fails so that Pi tries again, whatever Anthropic's words", async () => {
		const { message, told } = await ask(() => error("Monthly usage limit reached", LIMIT));
		assert.deepEqual(told, ["relay one limited"]);
		assert.equal(isRetryableAssistantError(message), true);
	});

	it("keeps Anthropic's words when no other account can answer", async () => {
		const { message } = await ask(() => error("Monthly usage limit reached", LIMIT), { limited: async () => false });
		assert.match(message.errorMessage ?? "", /Monthly usage limit reached/);
	});

	it("refused by a passing 429 reports nothing", async () => {
		const { message, told } = await ask(() => error("Too many requests", { status: 429 }));
		assert.deepEqual(told, []);
		assert.match(message.errorMessage ?? "", /Too many requests/);
	});

	it("paid from extra usage is reported", async () => {
		const { told } = await ask(
			() => new Response("", { headers: { "anthropic-ratelimit-unified-overage-status": "allowed" } }),
		);
		assert.deepEqual(told, ["relay one pays"]);
	});

	it("still gets its answer when the report fails", async () => {
		const { message } = await ask(() => error("At the limit", LIMIT), {
			limited: async () => {
				throw new Error("no server");
			},
		});
		assert.match(message.errorMessage ?? "", /At the limit/);
	});

	it("isn't sent when no account can answer, and says why without another try", async () => {
		const refusal = "Claude relay: no account can answer now. One is at its limit until Jan 5, 2026, 4:29 PM.";
		const { message, sent } = await ask(() => new Response(""), {}, { [REFUSAL_ENV]: refusal });
		assert.deepEqual(sent, []);
		assert.equal(message.errorMessage, refusal);
		assert.equal(isRetryableAssistantError(message), false);
	});
});
