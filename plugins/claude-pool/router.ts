// Which account answers a request, and what happens when one can't: the pool's routing on a session's worker. The server
// keeps the accounts' state and hands out leases (`Lease`); this runs one request through them in turn.
import { randomUUID } from "node:crypto";
import type { Api, Model } from "@earendil-works/pi-roam/v1";
import type {
	AssistantMessage,
	AssistantMessageEvent,
	SimpleStreamOptions,
	TranscriptContext,
} from "@earendil-works/pi-roam/v1/worker";
import type { RateLimitInfo } from "./cli/billing.ts";
import type { UpstreamFailure } from "./cli/claude-cli.ts";

/** One account the server lent a request: its id, its token, and the token's fingerprint (which `blocked` names). */
export type Lease = { readonly account: string; readonly token: string; readonly fingerprint: string };

/** Why an account is set aside, and until when (ms). */
export type Block = { readonly reason: "quota" | "auth"; readonly until: number };

/** What the router asks of the server. */
export type Pool = {
	/** An account for `session`, none of `excluded`: the session's own while it may, else the next in turn. */
	lease(session: string, excluded: readonly string[]): Promise<Lease | { readonly none: string }>;
	/** The account behind `lease` met `block`. */
	blocked(lease: Lease, block: Block): Promise<void>;
	/** A reading of the account's plan limits. */
	usage(account: string, info: RateLimitInfo): void;
};

/** A request through one account's token (`env` carries it). */
export type Source = (
	model: Model<Api>,
	context: TranscriptContext,
	options: SimpleStreamOptions & {
		onRateLimit?: (info: RateLimitInfo) => void;
		onFailure?: (failure: UpstreamFailure) => void;
	},
) => AsyncIterable<AssistantMessageEvent>;

/** Without a reset time, an account whose limit was reached is tried again after this. */
export const QUOTA_RETRY_MS = 60_000;
/** The latest time a block may name: JavaScript's. */
const LATEST = 8.64e15;
const NEVER = Number.MAX_SAFE_INTEGER;

/**
 * Whether a failure was the account's: its token refused (`auth`, until the token changes) or its plan's limit reached
 * (`quota`, until the limit resets). Anything else is not, and no other account is tried for it.
 */
export function accountFailure(message: string, failure: UpstreamFailure = {}, now = Date.now()): Block | undefined {
	// Claude Code prefixes a refused token with "Failed to authenticate." (seen live through Claude Code 2.1).
	if (
		failure.status === 401 ||
		/\bstatus 401\b|(?:^|: )(?:Failed to authenticate\b|API Error:\s*401\b|HTTP\s+401\b|authentication_error\b|Invalid API key\b|OAuth token (?:has )?expired\b)/i.test(
			message,
		)
	)
		return { reason: "auth", until: NEVER };
	const rejected = failure.rateLimit?.status === "rejected" || failure.unifiedStatus === "rejected";
	if (
		failure.status === 429 ||
		rejected ||
		/\bstatus 429\b|(?:^|: )(?:Claude quota exceeded\b|API Error:\s*429\b|HTTP\s+429\b|You're out of extra usage\b|You've hit your limit\b)/i.test(
			message,
		)
	) {
		const at = (seconds: number | undefined) => (seconds === undefined ? Number.NaN : seconds * 1000);
		const candidates = [at(failure.rateLimit?.resetsAt as number | undefined), at(failure.unifiedReset)];
		const reset = candidates.find((ms) => Number.isSafeInteger(Math.round(ms)) && ms > now && ms <= LATEST);
		const retryAfter = at(failure.retryAfter);
		const until =
			reset !== undefined
				? Math.round(reset)
				: Number.isFinite(retryAfter) && retryAfter > 0 && now + retryAfter <= LATEST
					? now + Math.round(retryAfter)
					: now + QUOTA_RETRY_MS;
		return { reason: "quota", until };
	}
	return undefined;
}

function errorEvent(
	model: Model<Api>,
	message: string,
	aborted: boolean,
	partial?: AssistantMessage,
): AssistantMessageEvent {
	const error: AssistantMessage = {
		role: "assistant",
		api: model.api,
		provider: model.provider,
		model: model.id,
		content: [],
		timestamp: Date.now(),
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		...partial,
		stopReason: aborted ? "aborted" : "error",
		errorMessage: message,
	};
	return { type: "error", reason: aborted ? "aborted" : "error", error };
}

/** `message` without any token in it: the leased ones, and anything that looks like one. */
export function redact(message: string, tokens: readonly string[]): string {
	for (const token of tokens) if (token !== "") message = message.replaceAll(token, "[redacted]");
	return message.replace(/sk-ant-[A-Za-z0-9_-]+/g, "[redacted]");
}

const PARTIAL =
	"Claude (pool) stopped after part of the answer had come. Nothing was sent again by itself; send your message again to go on.";

/**
 * One request through the pool: the session's account first, then each other one once, while the failure is the
 * account's and nothing of the answer has come yet. Never after output: what was shown would be shown twice.
 */
export async function* routed(
	pool: Pool,
	source: Source,
	model: Model<Api>,
	context: TranscriptContext,
	options: SimpleStreamOptions = {},
): AsyncGenerator<AssistantMessageEvent> {
	// A request that asks for no caching (a compaction's) takes whichever account is next.
	const session = options.cacheRetention === "none" ? randomUUID() : (options.sessionId ?? randomUUID());
	const attempted: string[] = [];
	const tokens: string[] = [];
	let emitted = false;
	let partial: AssistantMessage | undefined;
	try {
		for (;;) {
			if (options.signal?.aborted) {
				yield errorEvent(model, "Operation aborted", true, emitted ? partial : undefined);
				return;
			}
			const lease = await pool.lease(session, attempted);
			if ("none" in lease) {
				yield errorEvent(model, lease.none, false);
				return;
			}
			attempted.push(lease.account);
			tokens.push(lease.token);
			let failure: UpstreamFailure | undefined;
			let start: Extract<AssistantMessageEvent, { type: "start" }> | undefined;
			let failed: Extract<AssistantMessageEvent, { type: "error" }> | undefined;
			const stream = source(model, context, {
				...options,
				env: { ...options.env, CLAUDE_CODE_OAUTH_TOKEN: lease.token },
				onRateLimit: (info) => pool.usage(lease.account, info),
				onFailure: (seen) => {
					failure = seen;
				},
			});
			for await (const event of stream) {
				if (event.type === "start") {
					// Held back until something comes: a start then a failure the next account answers is one answer.
					start = event;
					partial = event.partial;
					continue;
				}
				if (event.type === "error") {
					failed = event;
					partial = event.error;
					break;
				}
				if (start) {
					yield start;
					start = undefined;
				}
				if (event.type === "done") {
					yield event;
					return;
				}
				emitted = true;
				partial = event.partial;
				yield event;
			}
			if (!failed) throw new Error("Claude (pool): the request ended without an answer or an error");
			const aborted = failed.reason === "aborted" || options.signal?.aborted === true;
			const said = failed.error.errorMessage ?? "";
			const block = aborted ? undefined : accountFailure(said, failure);
			if (block) await pool.blocked(lease, block);
			const shown = emitted || failed.error.content.some((part) => part.type !== "text");
			if (aborted || shown || !block) {
				const message = aborted
					? "Operation aborted"
					: shown
						? PARTIAL
						: redact(said || "Claude (pool): the request failed.", tokens);
				yield errorEvent(model, message, aborted, emitted ? { ...failed.error, errorMessage: message } : undefined);
				return;
			}
		}
	} catch (error) {
		const message = emitted
			? PARTIAL
			: redact(
					`Claude (pool) failed here, before any account answered: ${error instanceof Error ? error.message : String(error)}`,
					tokens,
				);
		yield errorEvent(model, message, options.signal?.aborted === true, emitted ? partial : undefined);
	}
}
