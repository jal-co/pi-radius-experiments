// The first account's models, which a Claude relay offers as its own.
import {
	BACKGROUND_CONTEXT,
	type Context,
	type NativeWatchable,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type Self,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import {
	type ModelInfo,
	ModelProvider,
	type ModelsRefreshedAt,
	type ProviderId,
} from "@earendil-works/pi-roam/v1/providers";
import { ServerRuntime, Things, thingAs } from "@earendil-works/pi-roam/v1/server";

export type Offered = { readonly models: readonly ModelInfo[]; readonly refreshedAt: ModelsRefreshedAt };

const NOTHING: Offered = { models: [], refreshedAt: { kind: "none" } };
const AGAIN_MS = 15_000;
/** How long the relay's start waits for the models, so that a restarted Pi doesn't first offer none. */
const START_MS = 5_000;

const pause = (ms: number, signal: AbortSignal | undefined) =>
	new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => {
			clearTimeout(timer);
			resolve();
		});
	});

/** What the account that `first` names offers, followed for the life of `self`. */
export function offeredBy(
	self: Self<PiRoamPrincipal>,
	first: () => ProviderId | undefined,
): { readonly offered: NativeWatchable<Offered>; readonly changed: () => void } {
	const runtime = self.registry(ServerRuntime);
	const things = self.get(Things, {});
	const asProvider = thingAs(self, ModelProvider);
	const offered = self.writable<Offered>(NOTHING);
	let following: { readonly account: ProviderId | undefined; readonly cancel: () => void } | undefined;

	const follow = async (account: ProviderId, lifetime: Context, shown: () => void) => {
		const { abortSignal: signal } = lifetime;
		while (signal?.aborted !== true) {
			try {
				await runtime.value.host.root(async (server) => {
					if ((await things.kindOf({ thing: account }, server)) === null) return shown();
					const ref = await asProvider({ workspace: PI_WORKSPACE, thing: account }, server);
					const models = await ref.models.watch(lifetime);
					const refreshedAt = await ref.modelsRefreshedAt.watch(lifetime);
					const show = () => {
						if (signal?.aborted === true) return;
						offered.set({ models: models.value.rows, refreshedAt: refreshedAt.value });
						shown();
					};
					show();
					models.start(async () => show());
					refreshedAt.start(async () => show());
					await Promise.race([models.closed, refreshedAt.closed]);
				}, lifetime);
			} catch {
				// Its plugin isn't up yet, or it was just removed: asked again below.
			}
			await pause(AGAIN_MS, signal);
		}
	};

	const changed = (): Promise<void> => {
		const account = first();
		if (following !== undefined && following.account === account) return Promise.resolve();
		following?.cancel();
		const { context, cancel } = withCancel(BACKGROUND_CONTEXT);
		following = { account, cancel };
		if (account === undefined) {
			offered.set(NOTHING);
			return Promise.resolve();
		}
		return new Promise((resolve) => void follow(account, context, resolve));
	};
	self.open(
		async (context) => {
			await Promise.race([changed(), pause(START_MS, context.abortSignal)]);
		},
		() => following?.cancel(),
	);
	return { offered, changed: () => void changed() };
}
