// The sessions of the owner's Pis on other machines, for the sidebar: what a Pi says of its own, and what it heard.
import { arr, bool, EpochMs, method, nullable, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { threadsPlugin } from "./plugin.ts";

/** The most sessions a Pi tells of: the newest. */
export const MOST = 100;

export const FarState = oneOf("working", "failed", "needs-you", "done", "idle");
export type FarState = Static<typeof FarState>;

export const FarSession = obj({
	session: str({ pattern: "^[0-9a-f-]{36}$" }),
	name: str({ max: 300 }),
	state: FarState,
	at: EpochMs,
	repo: nullable(obj({ key: str({ max: 1000 }), name: str({ max: 300 }) })),
});
export type FarSession = Static<typeof FarSession>;

/** A Pi as it tells of itself: `address` opens its pages from anywhere (`null`: it has none), `root` is its Global. */
export const Machine = obj({
	name: str({ min: 1, max: 100 }),
	laptop: bool(),
	address: nullable(str({ max: 500, pattern: "^https://[^\\s?#]+$" })),
	root: str({ pattern: "^[0-9a-f-]{36}$" }),
	sessions: arr(FarSession, { max: MOST }),
});
export type Machine = Static<typeof Machine>;

export const FarMachine = obj({ machine: Machine, online: bool() });
export type FarMachine = Static<typeof FarMachine>;

/** A session to open in the desktop app: `machine` names the Pi it is in. */
export const Opening = obj({ machine: str({ min: 1, max: 100 }), session: str({ pattern: "^[0-9a-f-]{36}$" }) });
export type Opening = Static<typeof Opening>;

/** For the owner's pages alone. */
export const Machines = threadsPlugin.remote("machines", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { others: arr(FarMachine) },
	methods: {
		/** Has the desktop app open a session: it follows no link of another Pi's in a page. Whether a Mac was asked. */
		open: method(Opening, bool()),
	},
});

export const MachinesHere = threadsPlugin.local("machines-here", {
	version: 2,
	params: {},
	members: {
		others: arr(FarMachine),
		owner: nullable(str()),
		open: method(Opening, bool()),
	},
});
