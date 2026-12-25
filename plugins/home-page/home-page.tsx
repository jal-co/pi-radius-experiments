// The page: a greeting, what waits for the person, what works now and the last sessions; beside them how much of the
// plans is used, and the ways into this Pi's own settings.
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	homePath,
	PiMark,
	useComponent,
	useLinkHref,
	useLinks,
	useMe,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useState } from "react";
import { OpenSessions, RecentSessions } from "./contract.ts";
import { type CommandSays, FromCommand } from "./from-command.ts";
import {
	Button,
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	ErrorLine,
	PlusIcon,
	Skeleton,
} from "./kit/kit.js";
import { PlanLimits } from "./plan-limits.tsx";
import { Heading, Project, ROW } from "./rows.tsx";
import { type Session, standingOf, type Wait } from "./standing.ts";
import { useRequests } from "./use-requests.ts";
import { greeting, summary } from "./words.ts";
import { Working } from "./working.tsx";
import { YourPi } from "./your-pi.tsx";

const IN_CODING = { kind: "app", app: CodingApp } as const;
const NOTHING: CommandSays = { tasks: [], answered: [], hidden: [] };
const MOST_WAITING = 5;
const MOST_EARLIER = 6;

export function HomePage() {
	const Command = useComponent(FromCommand);
	return Command === undefined ? <Page says={NOTHING} /> : <Command>{(says) => <Page says={says} />}</Command>;
}

function Page({ says }: { readonly says: CommandSays | undefined }) {
	const now = useNow();
	const me = useMe();
	const href = useLinkHref();
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const recent = useSelection(RecentSessions, { workspace: PI_WORKSPACE });
	const open = useSelection(OpenSessions, { workspace: PI_WORKSPACE });
	const requests = useRequests();
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const failed = [recent, open].find((list) => list.kind === "failed");
	const error = (failed?.kind === "failed" ? failed.error : undefined) ?? requests.error;
	const standing =
		says !== undefined && recent.kind === "ready" && open.kind === "ready" && requests.rows !== undefined
			? standingOf([...open.rows, ...recent.rows], requests.rows, says, now)
			: undefined;
	const projectOf = (session: Session) => says?.tasks.find((task) => task.session === session.row)?.project;
	return (
		<div data-ui="home" style={{ display: "contents" }}>
			<main className="@container h-full overflow-y-auto font-sans text-foreground" data-home-page="">
				<div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-8 pb-16 @3xl:px-10 @3xl:pt-16">
					<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
						<div className="min-w-0">
							<h1 className="text-xl font-semibold tracking-tight text-balance">
								{greeting(me?.kind === "person" ? me.name : undefined, new Date(now).getHours())}
							</h1>
							<p className="mt-1 min-h-5 text-sm text-muted-foreground" data-home-summary="">
								{standing && summary(standing.waiting.length, standing.working.length)}
							</p>
						</div>
						{root && (
							<Button asChild size="lg">
								<a data-home-new="" href={href(homePath(["~new", root], CodingApp))}>
									<PlusIcon data-icon="inline-start" />
									New session
								</a>
							</Button>
						)}
					</header>
					<div className="grid gap-x-16 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
						<div className="flex min-w-0 flex-col gap-10">
							{error && <ErrorLine text={`Couldn't read what waits for you: ${error}`} />}
							{standing ? (
								<>
									<Waiting waiting={standing.waiting} projectOf={projectOf} />
									<Working sessions={standing.working} projectOf={projectOf} />
									<Earlier sessions={standing.earlier} projectOf={projectOf} />
								</>
							) : (
								!error && <Skeleton className="h-60 rounded-xl" data-home-loading="" />
							)}
						</div>
						<aside className="flex min-w-0 flex-col gap-10">
							<PlanLimits now={now} />
							{root && <YourPi root={root} />}
						</aside>
					</div>
				</div>
			</main>
		</div>
	);
}

type ProjectOf = (session: Session) => string | undefined;

const DOTS: Record<Wait["kind"], string> = {
	asks: "bg-warning",
	merge: "bg-success",
	merged: "bg-success",
	failed: "bg-destructive",
	stuck: "bg-destructive",
	ready: "bg-success",
	answer: "bg-info",
};

function Waiting({ waiting, projectOf }: { readonly waiting: readonly Wait[]; readonly projectOf: ProjectOf }) {
	const [all, setAll] = useState(false);
	if (waiting.length === 0)
		return (
			<section aria-label="Waiting for you" className="flex min-h-60 rounded-xl border bg-card/40">
				<Empty>
					<EmptyHeader>
						<EmptyMedia>
							<PiMark size={56} />
						</EmptyMedia>
						<EmptyTitle className="text-base">All caught up</EmptyTitle>
						<EmptyDescription>What needs you next shows up here.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			</section>
		);
	const shown = all ? waiting : waiting.slice(0, MOST_WAITING);
	return (
		<section aria-label="Waiting for you" className="rounded-xl border bg-card/40 p-2">
			<h2 className="px-3 pt-2 pb-1 text-sm text-muted-foreground">Waiting for you</h2>
			<ul>
				{shown.map((wait) => (
					<li key={wait.key}>
						{wait.session ? (
							<Project session={wait.session} known={projectOf(wait.session)}>
								{(project) => <WaitRow wait={wait} project={project} />}
							</Project>
						) : (
							<WaitRow wait={wait} project={undefined} />
						)}
					</li>
				))}
			</ul>
			{waiting.length > MOST_WAITING && (
				<Button className="mt-1 ml-1 text-muted-foreground" onClick={() => setAll(!all)} size="sm" variant="ghost">
					{all ? "Show fewer" : `Show all ${waiting.length}`}
				</Button>
			)}
		</section>
	);
}

function WaitRow({ wait, project }: { readonly wait: Wait; readonly project: string | undefined }) {
	const links = useLinks();
	const href = useLinkHref();
	const to = wait.session
		? links.href({ kind: "workspace", workspace: wait.session.row }, IN_CODING)
		: href(homePath(["~inbox", ...(wait.request ? [wait.request] : [])], CodingApp));
	return (
		<a
			className="flex items-start gap-3 rounded-lg px-3 py-2.5 outline-none transition-[background-color] hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
			data-home-wait={wait.kind}
			href={to}
		>
			<span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${DOTS[wait.kind]}`} />
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-medium">{wait.title}</span>
				<span className="line-clamp-2 text-sm break-words text-muted-foreground">{wait.why}</span>
			</span>
			<span className="flex max-w-2/5 shrink-0 items-baseline gap-3 text-sm text-muted-foreground">
				{project && <span className="hidden truncate @xl:block">{project}</span>}
				<TimeAgo at={wait.at as never} className="tabular-nums" />
			</span>
		</a>
	);
}

function Earlier({ sessions, projectOf }: { readonly sessions: readonly Session[]; readonly projectOf: ProjectOf }) {
	const links = useLinks();
	const href = useLinkHref();
	if (sessions.length === 0) return null;
	return (
		<section aria-labelledby="home-earlier">
			<Heading id="home-earlier" title="Earlier">
				<a
					className="-my-3 py-3 text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground focus-visible:underline"
					href={href(homePath([], CodingApp))}
				>
					All sessions
				</a>
			</Heading>
			<ul>
				{sessions.slice(0, MOST_EARLIER).map((session) => (
					<li className="border-b" key={session.row}>
						<Project session={session} known={projectOf(session)}>
							{(project) => (
								<a
									className={ROW}
									data-home-earlier={session.row}
									href={links.href({ kind: "workspace", workspace: session.row }, IN_CODING)}
								>
									<span className="min-w-0 truncate font-medium">{session.name}</span>
									{project && (
										<span className="max-w-2/5 shrink-0 truncate text-muted-foreground">{project}</span>
									)}
									<TimeAgo
										at={session.touchedAt}
										className="ml-auto shrink-0 text-muted-foreground tabular-nums"
									/>
								</a>
							)}
						</Project>
					</li>
				))}
			</ul>
		</section>
	);
}

/** The time, again each minute and as the page is looked at again: a timer stops while a device sleeps. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const read = () => setNow(Date.now());
		const timer = setInterval(read, 60_000);
		document.addEventListener("visibilitychange", read);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", read);
		};
	}, []);
	return now;
}
