// What is known of each account, for every Claude relay of this Pi.
import {
	EpochMs,
	type FacetHost,
	method,
	ne,
	obj,
	opt,
	type PiRoamPrincipal,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ExtraUsage } from "./limit.ts";
import { relayPlugin } from "./plugin.ts";
import { Account, Accounts, Problem, unseen } from "./standing.ts";

const Known = relayPlugin.table("accounts", {
	version: 1,
	columns: {
		account: ProviderId,
		exhaustedUntil: EpochMs,
		extraUsage: str<ExtraUsage>(),
		checkedAt: EpochMs,
		triedAt: EpochMs,
		problem: str<Account["problem"]>(),
	},
	key: ["account"],
});

/** It checks no caller: `server.ts` does. */
export const Ledger = relayPlugin.local("ledger", {
	version: 1,
	params: {},
	members: {
		accounts: Accounts,
		read: method(obj({ account: ProviderId }), Account),
		note: method(
			obj({
				account: ProviderId,
				exhaustedUntil: opt(EpochMs),
				extraUsage: opt(ExtraUsage),
				checkedAt: opt(EpochMs),
				triedAt: opt(EpochMs),
				problem: opt(Problem),
			}),
			Account,
		),
	},
});

const MOST = 200;

export function serveLedger(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Ledger, (_params, self) => {
		const known = self.table(Known);
		const all = self.queries(
			known,
			{ map: (account) => account },
			{ all: [obj({}), () => query(Known).where((row) => ne(row.account, "" as ProviderId))] },
		);
		const rows = self.liveQuery(all.all, {}, { first: MOST });
		return {
			accounts: self.derive([rows], ([{ rows: accounts }]) => accounts),
			read: ({ account }, ctx) => self.tx(async (tx) => (await tx.get(known, { account })) ?? unseen(account), ctx),
			note: (change, ctx) =>
				self.tx(async (tx) => {
					const { account } = change;
					const now = { ...((await tx.get(known, { account })) ?? unseen(account)), ...change };
					tx.put(known, now);
					return now;
				}, ctx),
		};
	});
}
