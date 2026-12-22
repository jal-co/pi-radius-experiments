// What the server hears: from a session's worker how a run ended, from the owner's pages which chat they look at. And
// what it tells the pages: the chat of the alert that was clicked.
import { bool, EpochMs, method, nullable, obj, oneOf, Server, SessionId, type Static, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { alertsPlugin } from "./plugin.ts";

export const Clicked = obj({ session: WorkspaceId, at: EpochMs });
export type Clicked = Static<typeof Clicked>;

export const Ended = obj({ kind: oneOf("done", "failed"), text: str({ max: 400 }) });
export type Ended = Static<typeof Ended>;

/** For the owner's pages. */
export const AlertsDesk = alertsPlugin.remote("desk", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { clicked: nullable(Clicked) },
	methods: {
		/** `page` (an id of its own) has the focus with `session` open; `null`: it lost the focus, or shows no chat. */
		looking: method(obj({ page: str({ max: 60 }), session: nullable(WorkspaceId) })),
		/** Whether the page asking first is the one to open the chat of the alert clicked `at`. */
		take: method(obj({ at: EpochMs }), bool()),
	},
});

/** For a session's own worker. */
export const SessionEnds = alertsPlugin.remote("ends", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { ended: method(Ended) },
});
