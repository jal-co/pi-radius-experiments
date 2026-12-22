// The command center's contract. Data only: every facet imports it.
//
// `BoardKind`: one board per Pi. It keeps what Pi Roam doesn't know: the Linear issues as an agent last read them, which
// session works on which issue (with its folder, machine and PR), and which session coordinates. Sessions' states and
// waiting requests are Pi Roam's own and read live, never copied here.

import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	opt,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { commandPlugin } from "./plugin.ts";

/** The board's view: the coding app hosts it in its main area, its sidebar beside it. */
export const CommandView = commandPlugin.view("board");

/** A Linear issue as its card shows it. */
export const Issue = obj({
	id: str({ min: 1, max: 40 }),
	title: str({ max: 500 }),
	url: str({ max: 500 }),
	state: str({ max: 80 }),
	stateType: opt(str({ max: 40 })),
	priority: opt(int({ min: 0, max: 4 })),
	team: opt(str({ max: 40 })),
	project: opt(str({ max: 200 })),
	branch: opt(str({ max: 200 })),
	description: opt(str({ max: 4000 })),
});
export type Issue = Static<typeof Issue>;

/** A session launched for an issue, or one that reported itself. */
export const Task = obj({
	session: SessionId,
	issue: opt(str({ max: 40 })),
	team: opt(str({ max: 40 })),
	machine: opt(str({ max: 200 })),
	folder: opt(str({ max: 1000 })),
	pr: opt(str({ max: 500 })),
	note: opt(str({ max: 300 })),
	done: opt(bool()),
});
export type Task = Static<typeof Task>;

export const Board = obj({
	issues: arr(Issue, { max: 200 }),
	refreshedAt: int({ min: 0 }),
	tasks: arr(Task, { max: 500 }),
	coordinator: union([SessionId, nul()]),
});
export type Board = Static<typeof Board>;
export const EMPTY: Board = { issues: [], refreshedAt: 0, tasks: [], coordinator: null };

/** What a session says of its own work. */
export const Report = obj({ pr: opt(str({ max: 500 })), note: opt(str({ max: 300 })), done: opt(bool()) });

export const BoardKind = commandPlugin.thing("board", {
	version: 1,
	state: { board: Board },
	methods: {
		setIssues: method(obj({ issues: arr(Issue, { max: 200 }) })),
		launched: method(Task),
		setCoordinator: method(obj({ session: SessionId })),
		report: method(Report),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["board"], atLeast: viewer },
		/** People put launches on the board and pick the Command session. */
		write: {
			label: messages.message("tickWrite"),
			for: "people",
			gives: ["read", "launched", "setCoordinator"],
			atLeast: editor,
		},
		/** Every session's agents: a report on their own work; the issues only as the Command session (server.ts). */
		use: {
			label: messages.message("tickUse"),
			for: "agents",
			gives: ["read", "setIssues", "report"],
			atLeast: viewer,
		},
	},
	seed: { name: "Command board", input: {} },
});
export type BoardId = IdOf<typeof BoardKind>;
export const BoardId = str<BoardId>();

/** Every session of the Pi, the newest activity first. */
export const AllSessions = commandPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** Every project of the Pi: Launch reuses the one named after the repository. */
export const AllProjects = commandPlugin.selection("projects", {
	kinds: [Project],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
