// What stands beside a session's row while the pointer rests on it, or in a dialog from its menu: its machine, its checkout (folder, worktree,
// branch, changes) and the programs listening there.
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useCallback, useEffect, useSyncExternalStore } from "react";
import { ask, useAsking } from "./asking.ts";
import { type Look, SessionRepos } from "./contract.ts";
import { closeCard, useCardRow } from "./hover.ts";
import {
	Badge,
	cn,
	Dialog,
	DialogContent,
	DialogTitle,
	FolderIcon,
	GitBranchIcon,
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
	LaptopIcon,
	RadioTowerIcon,
	ServerIcon,
	Spinner,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import type { Machines } from "./session-row.tsx";

/** What each session's machine last said; asked again once older than `FRESH`. */
type Said = { readonly at: number; readonly look?: Look | null; readonly failed?: boolean };
const said = new Map<string, Said>();
const readers = new Set<() => void>();
const FRESH = 5000;
const NO_READ = [] as const;

/** What `session`'s machine said, and the call that asks it. */
function useLook(session: WorkspaceId): readonly [Said | undefined, () => void] {
	const hold = useHeld(SessionRepos, { session: sessionOf(session) }, NO_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(held);
	const now = useSyncExternalStore(subscribe, () => said.get(session));
	const ask = useCallback(() => {
		const before = said.get(session);
		if (held === undefined || (before !== undefined && Date.now() - before.at < FRESH)) return;
		const say = (next: Said) => {
			said.set(session, next);
			for (const read of readers) read();
		};
		say({ ...before, at: Date.now() });
		void overlap((ctx) => held.plain.look({}, ctx)).then((result) => {
			if (result.kind === "done") say({ at: Date.now(), look: result.value });
			else if (result.kind === "failed") say({ ...before, at: 0, failed: true });
		});
	}, [held, overlap, session]);
	return [now, ask];
}

function subscribe(changed: () => void): () => void {
	readers.add(changed);
	return () => readers.delete(changed);
}

type CardProps = { readonly session: WorkspaceId; readonly name: string; readonly machines: Machines };

/** `children`, the row (one element), with its card beside it. */
export function SessionCard({ session, name, machines, children }: CardProps & { readonly children: ReactNode }) {
	const [, ask] = useLook(session);
	const { open, instant, row, card } = useCardRow(session, ask);
	return (
		// Opened and closed by the list (`hover.ts`); from the library, where it stands and what Escape does.
		<HoverCard closeDelay={NEVER} onOpenChange={(next: boolean) => next || closeCard()} open={open} openDelay={NEVER}>
			<HoverCardTrigger asChild {...row}>
				{children}
			</HoverCardTrigger>
			<HoverCardContent
				align="start"
				alignOffset={-6}
				// The gap to the row is the card's too, so the way over it isn't leaving.
				className={cn(
					"w-72 p-3 font-sans before:absolute before:inset-y-0 before:-left-4 before:w-4",
					instant && "animate-none!",
				)}
				collisionPadding={8}
				data-threads-card=""
				side="right"
				sideOffset={16}
				{...card}
			>
				<Card machines={machines} name={name} session={session} />
			</HoverCardContent>
		</HoverCard>
	);
}

const NEVER = 1e9;

/** The same, asked for from a row's menu: the way in without a pointer that hovers. */
export function DetailsDialog({ machines }: { readonly machines: Machines }) {
	const { t } = useMessages(messages);
	const asking = useAsking();
	if (asking?.details !== true) return null;
	return (
		<Dialog onOpenChange={(open: boolean) => open || ask(undefined)} open>
			<DialogContent aria-describedby={undefined} className="font-sans">
				<DialogTitle className="sr-only">{t("details")}</DialogTitle>
				<Card machines={machines} name={asking.name} session={asking.session} />
			</DialogContent>
		</Dialog>
	);
}

function Card({ session, name, machines }: CardProps) {
	const { t } = useMessages(messages);
	const where = useConversationLocation(sessionOf(session), undefined);
	const location = where.kind === "ready" ? where.chosen : null;
	const [answer, askMachine] = useLook(session);
	useEffect(askMachine, [askMachine]);
	const look = answer?.look;
	const failed = answer?.failed === true;
	const here = location !== null && machines.here.has(location.machine);
	// A port of this machine's opens from this machine's own browser alone.
	const opens = here && ["localhost", "127.0.0.1"].includes(window.location.hostname);
	return (
		<div className="flex flex-col gap-2">
			<p className="line-clamp-2 leading-5 font-medium">{name}</p>
			<dl className="flex flex-col gap-1 text-xs text-muted-foreground">
				{location === null ? null : (
					<Fact icon={here ? <LaptopIcon /> : <ServerIcon />} label={t("machine")}>
						{machines.names.get(location.machine) ?? t("otherMachine")}
					</Fact>
				)}
				{look ? (
					<>
						<Fact icon={<FolderIcon />} label={t("folder")}>
							<span className="truncate font-mono text-[11px]" title={look.folder}>
								{look.folder.split("/").at(-1)}
							</span>
							{look.worktree ? <Badge className="text-muted-foreground" variant="secondary">{t("worktree")}</Badge> : null}
						</Fact>
						<Fact icon={<GitBranchIcon />} label={t("branch")}>
							<span className="truncate font-mono text-[11px]" title={look.branch}>
								{look.branch}
							</span>
							{look.changes === 0 ? null : <span className="shrink-0">{t("changes", look.changes)}</span>}
						</Fact>
						{look.ports.map(({ port, name: program }) => (
							<Fact icon={<RadioTowerIcon className="text-success" />} key={`${port} ${program}`} label={t("port")}>
								{opens ? (
									<a
										className="font-mono text-[11px] text-foreground underline-offset-4 hover:underline"
										href={`http://localhost:${port}`}
										rel="noreferrer"
										target="_blank"
									>
										:{port}
									</a>
								) : (
									<span className="font-mono text-[11px] text-foreground">:{port}</span>
								)}
								<span className="truncate">{program}</span>
							</Fact>
						))}
						{look.ports.length === 0 ? (
							<Fact icon={<RadioTowerIcon />} label={t("port")}>
								{t("noPorts")}
							</Fact>
						) : null}
					</>
				) : failed ? (
					<p>{t("lookFailed")}</p>
				) : look === undefined ? (
					<p className="flex items-center gap-2">
						<Spinner className="size-3" />
						{t("looking")}
					</p>
				) : null}
			</dl>
		</div>
	);
}

function Fact({ icon, label, children }: { readonly icon: ReactNode; readonly label: string; readonly children: ReactNode }) {
	return (
		<div className="flex h-5 min-w-0 items-center gap-2 [&_svg]:size-3.5 [&_svg]:shrink-0">
			<dt className="flex">
				{icon}
				<span className="sr-only">{label}</span>
			</dt>
			<dd className="flex min-w-0 flex-1 items-center gap-2">{children}</dd>
		</div>
	);
}
