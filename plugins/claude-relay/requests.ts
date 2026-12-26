import type { Provider } from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { lazyStream, type StreamOptions } from "@earendil-works/pi-roam/v1/worker";
import type { RelayId } from "./contract.ts";
import { limitedUntil, paysPastLimit } from "./limit.ts";
import { ACCOUNT_ENV, REFUSAL_ENV, RELAY_ENV } from "./own.ts";

export type Reports = {
	limited(relay: RelayId, account: ProviderId, until: number): Promise<boolean>;
	pays(relay: RelayId, account: ProviderId): Promise<void>;
};

type Fetch = typeof globalThis.fetch;

/** pi-ai's Anthropic provider, telling `reports` of each account's limit. Pi's own retry then gets the next account. */
export function relayed(anthropic: Provider, reports: Reports): Provider {
	const through = <O extends StreamOptions>(options: O | undefined) => {
		const { [RELAY_ENV]: relay, [ACCOUNT_ENV]: account, [REFUSAL_ENV]: refusal, ...env } = options?.env ?? {};
		if (refusal !== undefined || !relay || !account)
			return { refusal: refusal ?? "Claude relay: this request came without an account." };
		const fetch = watched(options?.fetch ?? globalThis.fetch, reports, relay as RelayId, account as ProviderId);
		return { options: { ...options, env, fetch } as unknown as O };
	};
	return {
		...anthropic,
		stream: (model, context, given) => {
			const { refusal, options } = through(given);
			return refusal === undefined ? anthropic.stream(model, context, options) : refused(model, refusal);
		},
		streamSimple: (model, context, given) => {
			const { refusal, options } = through(given);
			return refusal === undefined ? anthropic.streamSimple(model, context, options) : refused(model, refusal);
		},
	};
}

const refused = (model: Parameters<Provider["stream"]>[0], text: string) =>
	lazyStream(model, async () => {
		throw new Error(text);
	});

export function watched(fetch: Fetch, reports: Reports, relay: RelayId, account: ProviderId): Fetch {
	return async (input, init) => {
		const response = await fetch(input, init);
		try {
			if (paysPastLimit(response.headers)) await reports.pays(relay, account);
			if (response.ok) return response;
			const until = limitedUntil(response.status, response.headers, await response.clone().text(), Date.now());
			if (until === undefined) return response;
			return (await reports.limited(relay, account, until)) ? nextTry() : response;
		} catch (error) {
			init?.signal?.throwIfAborted();
			// The answer stands without the report; at a limit, the next refusal reports it again.
			console.warn("jalco.claude-relay: could not report an account's limit", error);
			return response;
		}
	};
}

/** Words Pi tries again for: Anthropic's own may say to give up, or to wait for hours. */
const nextTry = () => new Response("This Claude account is at its limit. Trying the next one.", { status: 429 });
