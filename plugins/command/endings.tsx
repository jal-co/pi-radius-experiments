// How a finished session leaves the sidebar's list: Clean up takes its worktree away, never with work that would be lost,
// and its chat is found again by Find past chats. The board does both (`settle`, `past`, `reopen`); here is what the
// rail's menus and rows ask with. Stash is jalco-sidebar's own.
import { type Context, type SessionId, sessionOf, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { InkEraserIcon, useAction, useHeld, useLinks } from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { type BoardId, BoardKind, isLaunched, type Past, type PastFound, type Settled, type Task } from "./contract.ts";
import {
	Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, ErrorLine, InputGroup, InputGroupAddon, InputGroupInput, SearchIcon, SidebarMenu,
	SidebarMenuButton, SidebarMenuItem,
} from "./kit/kit.js";
import { Busy, IN_CODING } from "./launch.tsx";
import { ago } from "./list.tsx";
import { messages } from "./messages.ts";
import { commandPlugin } from "./plugin.ts";
import { Confirm } from "./prompts.tsx";

type Asked = { readonly session: SessionId; readonly name: string };

/** What a menu or a row's button asked for: they are drawn apart from the board, which does it. */
let asked: Asked | undefined;
const listeners = new Set<() => void>();
function ask(next: Asked | undefined): void {
	asked = next;
	for (const each of listeners) each();
}
const useAsked = () =>
	useSyncExternalStore(
		(changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		() => asked,
	);

const isSession = (row: RailRow) => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
const askFor = async (row: RailRow) => ask({ session: sessionOf(row.workspace), name: row.name });

export const ENDINGS: readonly RailAction[] = [
	{ id: commandPlugin.id("clean-up"), title: messages.message("cleanUp"), order: 73, icon: InkEraserIcon, appliesTo: isSession, run: askFor },
];

/** What cleaning `name` up came to, in the person's words. */
export function cleanedWords(name: string, { worktree, detail }: Settled): string {
	switch (worktree) {
		case "dirty":
			return `${name} has uncommitted work, so nothing was removed.`;
		case "unpushed":
			return `${name} has commits that aren't pushed (${detail ?? "on no remote"}), so nothing was removed.`;
		case "failed":
			return `${name} wasn't cleaned up: ${detail ?? "git refused"}.`;
		case "removed":
			return `${name} is cleaned up. Its branch and commits stay.`;
		default:
			return `${name} is cleaned up.`;
	}
}

/** What Clean up will do to it, before a yes. */
export const CleanUpBody = ({ task }: { readonly task: Task | undefined }): ReactNode =>
	task && isLaunched(task) ? (
		<>
			<p>Stops it and removes its worktree for {task.branch ?? "its branch"}. The branch and its commits stay, and Find past chats brings it back.</p>
			<p>Work that isn't committed and pushed stops it. Ignored files in the worktree, like .env, go with it.</p>
		</>
	) : (
		<p>Stops it and takes it out of the list. No files are touched, and Find past chats brings it back.</p>
	);

/** The search for past chats, and the Clean up a menu asked for. */
export function Endings({ root, thing }: { readonly root: WorkspaceId; readonly thing: BoardId }) {
	const hold = useHeld(BoardKind.contract, { workspace: root, thing }, ["board"]);
	const board = hold.kind === "ready" ? hold.held.data.board : undefined;
	const write = hold.kind === "ready" ? hold.held.can.write : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const links = useLinks();
	const route = useRoute();
	const wanted = useAsked();
	const [finding, setFinding] = useState(false);
	const [said, setSaid] = useState<string>();
	const task = board?.tasks.find((each) => each.session === wanted?.session);

	const end = ({ session, name }: Asked) => {
		setSaid(undefined);
		void action.run(async (ctx) => {
			if (write === undefined) throw new Error("You need Editor at Global.");
			const done = await write.settle({ session, title: name.slice(0, 200) }, ctx);
			if (!done.archived || done.worktree === "main") setSaid(cleanedWords(name, done));
			// Its page has nothing to show any more.
			if (done.archived && route.kind === "target" && route.path.at(-1) === (session as string)) links.open({ kind: "thing", workspace: root, thing }, IN_CODING);
		});
	};
	const back = async (session: SessionId, place: string, ctx: Context) => {
		if (write === undefined) throw new Error("You need Editor at Global.");
		const { worktree, detail } = await write.reopen({ session, place, call: uuidv7() }, ctx);
		setSaid(worktree === "failed" ? `It's back, but without its worktree: ${detail ?? "git refused"}.` : undefined);
		links.open({ kind: "workspace", workspace: session as string as WorkspaceId }, IN_CODING);
	};

	return (
		<div data-ui="command" data-command-endings="">
			<SidebarMenu className="font-sans">
				<SidebarMenuItem>
					<SidebarMenuButton size="sm" className="text-muted-foreground pointer-coarse:h-11" onClick={() => setFinding(true)}>
						<SearchIcon />
						<span>Find past chats</span>
					</SidebarMenuButton>
				</SidebarMenuItem>
			</SidebarMenu>
			{action.pending && <p className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground" role="status"><Busy />Working…</p>}
			{said && !action.pending && (
				<p className="flex items-start gap-2 px-2 py-1 text-xs text-pretty wrap-anywhere text-muted-foreground" role="status">
					<span className="flex-1">{said}</span>
					<Button size="xs" variant="ghost" onClick={() => setSaid(undefined)}>Dismiss</Button>
				</p>
			)}
			<ErrorLine text={action.error} />
			{wanted && (
				<Confirm
					key={wanted.session}
					question={{ title: `Clean up ${wanted.name}?`, body: <CleanUpBody task={task} />, verb: "Clean up", danger: true, run: () => end(wanted) }}
					onClose={() => ask(undefined)}
				/>
			)}
			{finding && write && <Find past={(query, ctx) => write.past({ query }, ctx)} back={back} onClose={() => setFinding(false)} />}
		</div>
	);
}

/** Every chat put away, by its name, branch, pull request and words; a press brings one back and opens it. */
function Find({
	past,
	back,
	onClose,
}: {
	readonly past: (query: string, ctx: Context) => Promise<PastFound>;
	readonly back: (session: SessionId, place: string, ctx: Context) => Promise<void>;
	readonly onClose: () => void;
}) {
	const [query, setQuery] = useState("");
	const [found, setFound] = useState<PastFound>();
	const [failed, setFailed] = useState<string>();
	const { overlap } = useAction();
	const action = useAction();
	// biome-ignore lint/correctness/useExhaustiveDependencies: as the words change
	useEffect(() => {
		let live = true;
		const timer = setTimeout(() => {
			void overlap((ctx) => past(query.trim(), ctx)).then((result) => {
				if (!live) return;
				setFailed(result.kind === "failed" ? result.error : undefined);
				if (result.kind === "done") setFound(result.value);
			});
		}, found === undefined ? 0 : 250);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [query]);
	const restore = (row: Past) =>
		void action.run(async (ctx) => {
			await back(row.session, row.place, ctx);
			onClose();
		});
	return (
		<Dialog open onOpenChange={(open: boolean) => open || onClose()}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col font-sans sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Find past chats</DialogTitle>
					<DialogDescription>The ones you cleaned up. Bringing one back opens it.</DialogDescription>
				</DialogHeader>
				<InputGroup>
					<InputGroupAddon><SearchIcon /></InputGroupAddon>
					<InputGroupInput autoFocus aria-label="Find past chats" maxLength={300} placeholder="Words, title, branch or #PR" value={query} onChange={(event) => setQuery(event.target.value)} />
				</InputGroup>
				<ErrorLine text={failed ?? action.error} />
				<ul aria-busy={found === undefined} className="-mx-2 flex min-h-24 flex-col overflow-y-auto">
					{found?.rows.map((row) => (
						<li key={row.session} className="flex items-center gap-3 rounded-md px-2 py-2" data-past={row.session}>
							<div className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="truncate text-sm">{row.title}</span>
								<span className="text-xs wrap-anywhere text-muted-foreground">
									{[`Cleaned up ${ago(row.at)}`, row.issue, row.branch, row.pr && `PR #${row.pr.split("/").at(-1)}`].filter(Boolean).join(", ")}
								</span>
								{row.snippet && <span className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{row.snippet}</span>}
							</div>
							<Button aria-label={`Bring back ${row.title}`} className="pointer-coarse:h-11" disabled={action.pending} size="sm" variant="outline" onClick={() => restore(row)}>
								Bring back
							</Button>
						</li>
					))}
					{found?.rows.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">{query.trim() === "" ? "Nothing cleaned up yet." : "No past chat matches."}</li>}
					{found === undefined && failed === undefined && <li className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground"><Busy />Loading…</li>}
				</ul>
				{found?.more && <p className="text-xs text-muted-foreground">Only the first 50 are shown. Add a word to narrow it.</p>}
				{query.trim() !== "" && (found?.unheard ?? 0) > 0 && (
					<p className="text-xs text-pretty text-muted-foreground">{found!.unheard} older {found!.unheard === 1 ? "chat is" : "chats are"} found by title, branch and PR only.</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
