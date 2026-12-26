// The sessions at work, each with what it does now and since when: its agent says both, so each row holds it.
import { idOf, sessionOf } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { AgentKind, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { useLinks, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { Heading, Project, ROW } from "./rows.tsx";
import type { Session } from "./standing.ts";
import { doing } from "./words.ts";

export function Working({
	sessions,
	projectOf,
}: {
	readonly sessions: readonly Session[];
	readonly projectOf: (session: Session) => string | undefined;
}) {
	return (
		<section aria-labelledby="home-working">
			<Heading id="home-working" title="Working now" />
			{sessions.length === 0 ? (
				<p className="border-b py-3 text-sm text-muted-foreground">Nothing is running.</p>
			) : (
				<ul>
					{sessions.map((session) => (
						<li className="border-b" key={session.row}>
							<Project session={session} known={projectOf(session)}>
								{(project) => <WorkingRow project={project} session={session} />}
							</Project>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

function WorkingRow({ session, project }: { readonly session: Session; readonly project: string | undefined }) {
	const links = useLinks();
	const id = sessionOf(session.row);
	const things = useThings(session.row, { kind: AgentKind });
	const own = things.kind === "ready" ? things.rows.find((thing) => thing.from === null) : undefined;
	const agent = useThing(AgentKind, id, own && idOf(AgentKind, own), ["conversations"]);
	const main = session.summary?.main ?? ROOT_MAIN;
	const run =
		agent.kind === "ready"
			? agent.held.data.conversations.rows.find(({ conversation }) => conversation === main)?.run
			: undefined;
	const startedAt = run?.kind === "busy" ? run.work?.startedAt : undefined;
	return (
		<a
			className={ROW}
			data-home-working={session.row}
			href={links.href({ kind: "workspace", workspace: session.row }, { kind: "app", app: CodingApp })}
		>
			<span aria-hidden className="shrink-0">
				<WorkingMark working />
			</span>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">{session.name}</span>
				<span className="block truncate text-muted-foreground">
					{project ? `${doing(run)} in ${project}` : doing(run)}
				</span>
			</span>
			{startedAt !== undefined && (
				<TimeAgo at={startedAt} className="shrink-0 text-muted-foreground tabular-nums" />
			)}
		</a>
	);
}
