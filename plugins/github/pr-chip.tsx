// The pull request's chip: `#123` and one mark for its checks (failing, running, passing), opening the Pull request
// pane. In a session's header (`SessionParts`, slot `header`, where another app places the session) and in a
// session's composer footer (`ComposerParts`, slot `footer`, beside the model and the figures: the coding app's own
// session screen draws no header items).
// Read with the summary alone (no reviews or threads), at its mount and each end of the agent's turn; nothing when the
// branch has no pull request or it can't be read (the pane says why).

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComposerButtonProps, type SessionPartProps, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { CheckMark } from "./check-mark.tsx";
import { checksMark } from "./checks.ts";
import { PullRequest } from "./contract.ts";
import { PullRequestPane } from "./contract.web.ts";
import { Badge, Button } from "./kit/kit.js";
import { useLoad, useTurnEnds } from "./load.ts";
import { messages } from "./messages.ts";

/** The chip in a session's header: the main conversation's pull request, opening the view's own pane. */
export function HeaderChip({ session }: SessionPartProps) {
	return <PullRequestChip conversation={undefined} session={session} />;
}

/** The chip in a session's composer footer: its conversation's pull request; nothing outside a session. */
export function ComposerChip({ where }: ComposerButtonProps) {
	if (where.session === undefined) return null;
	return <PullRequestChip conversation={where.conversation} session={where.session} />;
}

/** The chip of conversation `conversation` of `session` (none: the main one), once it knows where it works. */
function PullRequestChip({
	session,
	conversation,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey | undefined;
}) {
	const where = useConversationLocation(session, conversation);
	if (where.kind !== "ready" || where.chosen === null) return null;
	return (
		<ChipAt
			conversation={where.key}
			key={`${where.key}\n${where.chosen.machine}\n${where.chosen.folder}`}
			location={where.chosen}
			opens={conversation}
			session={session}
		/>
	);
}

/** The chip reads no member of `PullRequest`: it calls `read`. */
const NOTHING = [] as const;

/** The chip for the pull request at `location`; `opens` is the conversation the pane opens at (none: the view's own). */
function ChipAt({
	session,
	conversation,
	location,
	opens,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly location: Location;
	readonly opens: ConversationKey | undefined;
}) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const hold = useHeld(PullRequest, { session }, NOTHING);
	const turns = useTurnEnds(session, conversation);
	const object = hold.kind === "ready" ? hold.held.plain : undefined;
	const read = useLoad(object === undefined ? undefined : turns, (_generation, ctx) =>
		object!.read({ at: location, details: false }, ctx),
	);
	if (read.kind !== "ready" || read.value.kind !== "pr") return null;
	const pr = read.value.pr;
	const mark = checksMark(pr.checks);
	const words =
		mark === "failing"
			? t("chipFailing")
			: mark === "running"
				? t("chipRunning")
				: mark === "passing"
					? t("chipPassing")
					: t("chipNoChecks");
	const label = t("chipLabel", pr.number, words);
	const content = (
		<>
			{mark === "none" ? null : <CheckMark mark={mark === "failing" ? "fail" : mark === "running" ? "running" : "pass"} />}
			<span className="tabular-nums">#{pr.number}</span>
		</>
	);
	return (
		<span className="contents" data-ui="github">
			{side === undefined ? (
				// Where the session shows without an area (its own view) there is no pane to open: the chip only says.
				<Badge className="font-sans text-muted-foreground" data-github-chip={mark} title={label} variant="ghost">
					{content}
				</Badge>
			) : (
				<Button
					aria-label={label}
					className="gap-1 px-1.5 font-sans font-normal text-muted-foreground"
					data-github-chip={mark}
					onClick={() => side.open(PullRequestPane, opens)}
					size="xs"
					title={label}
					variant="ghost"
				>
					{content}
				</Button>
			)}
		</span>
	);
}
