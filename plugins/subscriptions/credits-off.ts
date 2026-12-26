import { arr, type FacetHost, method, ne, obj, type PiRoamPrincipal, query } from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { CreditsOffMark } from "./contract.ts";
import { subscriptionsPlugin } from "./plugin.ts";

/** The accounts an owner marked as having usage credits off. It checks no caller: `server.ts` does. */
export const CreditsOff = subscriptionsPlugin.local("credits-off", {
	version: 1,
	params: {},
	members: {
		list: method(obj({}), arr(ProviderId)),
		set: method(CreditsOffMark),
	},
});

const Marks = subscriptionsPlugin.table("credits-off", {
	version: 1,
	columns: { provider: ProviderId },
	key: ["provider"],
});

export function serveCreditsOff(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(CreditsOff, (_params, self) => {
		const marks = self.table(Marks);
		const all = query(Marks).where((row) => ne(row.provider, "" as ProviderId));
		return {
			list: (_args, ctx) =>
				self.tx(async (tx) => {
					const marked: ProviderId[] = [];
					for await (const { provider } of tx.rows(marks, all)) marked.push(provider);
					return marked;
				}, ctx),
			set: ({ providerId, creditsOff }, ctx) =>
				self.tx(async (tx) => {
					if (creditsOff) tx.put(marks, { provider: providerId });
					else tx.delete(marks, { provider: providerId });
					return null;
				}, ctx),
		};
	});
}
