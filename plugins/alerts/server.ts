// Decides what is worth an alert, for the owner of this Mac. A session's worker says how each run ended; the requests
// waiting on the owner are followed as the owner, over a link of the server's own, so nothing shows that they may not
// see. The chat in front of them gives none, and looking at a chat takes its alerts away.
import {
	allow,
	type Context,
	constant,
	createHost,
	defineFacet,
	deny,
	epochNow,
	type FacetHost,
	type Host,
	memoryLinkPair,
	method,
	obj,
	type PiRoamPrincipal,
	RequestInbox,
	reportError,
	reportWarning,
	SessionId,
	until,
	Workspace,
	WorkspaceId,
	bool,
	EpochMs,
	nullable,
	str,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { PublicAddresses, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { join } from "node:path";
import { AlertsDesk, Clicked, Ended, SessionEnds } from "./contract.ts";
import { type Line, openHelper, type Outlet } from "./helper.ts";
import { Looking } from "./looking.ts";
import { alertsPlugin } from "./plugin.ts";
import { hostsNamed, openRemote, openSocket, type Remote } from "./remote.ts";
import { plainLine } from "./text.ts";

const SERVER = { kind: "server" } as const;
const PRESENT = allow({});
const NOT_YOURS = deny("alerts: not given to this caller");
const ENDS = { done: "Finished", failed: "Failed" } as const;

const Notifier = alertsPlugin.local("notifier", {
	version: 1,
	params: {},
	members: {
		clicked: nullable(Clicked),
		owner: nullable(str()),
		looking: method(obj({ page: str(), session: nullable(WorkspaceId) })),
		take: method(obj({ at: EpochMs }), bool()),
		ended: method(obj({ session: SessionId, ended: Ended })),
	},
});

/** Starts what shows the alerts, its files in `folder`; `clicked` hears the session of each one clicked. */
type Opens = (folder: string, clicked: (session: string) => void, failed: (what: string, error: unknown) => void) => Outlet;

/** Serves the alerts on `host`; `open` starts what shows them. */
export function serveAlerts(host: FacetHost<PiRoamPrincipal>, open: Opens): void {
	host.serve(Notifier, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const addresses = self.registry(PublicAddresses);
		const things = self.get(Things, {});
		const clicked = self.writable<Clicked | null>(null);
		const owner = self.writable<string | null>(null);
		const looking = new Looking();
		let outlet: Outlet | undefined;
		let asOwner: Host<PiRoamPrincipal> | undefined;
		let taken = 0;

		self.onLive(async (ctx) => {
			const person = await things.owner({}, ctx);
			owner.set(person);
			outlet = open(
				join(runtime.value.cacheDir, alertsPlugin.name),
				(session) => clicked.set({ session: session as WorkspaceId, at: epochNow() }),
				(what, error) => reportWarning(`alerts: ${what}: ${String(error)}`, ctx),
			);
			const client = createHost<PiRoamPrincipal>({ onError: (error) => reportError("alerts: the owner's link", error, ctx) });
			try {
				const [up, down] = memoryLinkPair();
				runtime.value.host.accept(up, { principal: { kind: "person", person, name: "" } }, ctx);
				client.connect(down, { principal: SERVER }, ctx);
				await client.load([], ctx);
				asOwner = client;
				const inbox = await client.get(RequestInbox, {}, ctx);
				/** The requests open now, alerted or there before. */
				let open: ReadonlySet<string> | undefined;
				let revision: string | undefined;
				for (;;) {
					revision = await until(inbox.revision, (now) => now !== revision, ctx);
					const { rows } = await inbox.actionablePage({ limit: 100 }, ctx);
					const before = open;
					open = new Set(rows.map((row) => row.request));
					for (const request of before ?? []) if (!open.has(request)) outlet.send({ clear: { id: request } });
					if (before === undefined) continue;
					for (const row of rows) {
						if (before.has(row.request)) continue;
						const session = row.conversation?.session ?? row.workspace;
						outlet.send({
							show: {
								id: row.request,
								session,
								title: await nameOf(session as WorkspaceId, ctx),
								subtitle: "Needs you",
								body: plainLine(row.description),
								looking: looking.at(session),
								...linkTo(session),
							},
						});
					}
				}
			} finally {
				asOwner = undefined;
				outlet.close();
				outlet = undefined;
				await client.close(ctx).catch(() => {});
			}
		});

		/** The chat's address for a browser elsewhere, once this Pi has one. */
		const linkTo = (session: string) => {
			const at = addresses.value[0];
			if (at === undefined) return {};
			return { url: `${at.kind === "relay" ? at.base : at.origin}/at/w/${session}?app=${CodingApp}` };
		};

		/** The session's name, as its owner sees it. */
		const nameOf = async (workspace: WorkspaceId, ctx: Context): Promise<string> => {
			if (asOwner === undefined) return "Pi Roam";
			const held = asOwner.hold(Workspace, { workspace }, ctx);
			try {
				const info = await until(held.info, () => true, ctx);
				return info?.present ? info.name : "Pi Roam";
			} finally {
				held.release();
			}
		};

		return {
			clicked: self.derive([clicked], ([now]) => now),
			owner: self.derive([owner], ([now]) => now),
			looking: async ({ page, session }) => {
				looking.set(page, session);
				if (session !== null) outlet?.send({ clear: { session } });
				return null;
			},
			take: async ({ at }) => {
				if (clicked.value?.at !== at || taken === at) return false;
				taken = at;
				return true;
			},
			ended: async ({ session, ended }, ctx) => {
				outlet?.send({
					show: {
						id: `run:${session}`,
						session,
						title: await nameOf(session as unknown as WorkspaceId, ctx),
						subtitle: ENDS[ended.kind],
						body: plainLine(ended.text),
						looking: looking.at(session),
						...linkTo(session),
					},
				});
				return null;
			},
		};
	});

	host.serve(
		AlertsDesk,
		(_params, _principal, _admitted, self) => {
			const notifier = self.get(Notifier, {});
			return {
				clicked: notifier.clicked,
				looking: (args, ctx) => notifier.looking(args, ctx),
				take: (args, ctx) => notifier.take(args, ctx),
			};
		},
		{
			admit: (_params, principal, self) => {
				const notifier = self.get(Notifier, {});
				return self.derive([notifier.owner], ([owner]) => (principal.kind === "person" && principal.person === owner ? PRESENT : NOT_YOURS));
			},
		},
	);

	host.serve(
		SessionEnds,
		({ session }, _principal, _admitted, self) => {
			const notifier = self.get(Notifier, {});
			return { ended: (ended, ctx) => notifier.ended({ session, ended }, ctx) };
		},
		{ admit: ({ session }, principal) => constant(principal.kind === "worker" && principal.session === session ? PRESENT : NOT_YOURS) },
	);
}

export default defineFacet((host) => {
	serveAlerts(host, process.platform === "darwin" ? openMac : openSocket);
});

/** This Mac's app, for the alerts of the Pis on the owner's other machines too. */
const openMac: Opens = (folder, clicked, failed) => {
	const remotes = new Map<string, Remote>();
	const helper = openHelper(
		folder,
		(session) => {
			const at = session.lastIndexOf(":");
			if (at < 0) clicked(session);
			else remotes.get(session.slice(0, at))?.click(session.slice(at + 1));
		},
		failed,
	);
	// This Mac's app can show those Pis, so a click opens it, not a browser.
	const show = (line: Line) => helper.send("show" in line ? { show: { ...line.show, url: undefined } } : line);
	for (const name of hostsNamed()) remotes.set(name, openRemote(name, show));
	return {
		send: helper.send,
		close: () => {
			for (const remote of remotes.values()) remote.close();
			helper.close();
		},
	};
};
