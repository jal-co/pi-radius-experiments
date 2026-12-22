// What the Pull request pane shows for one read: the pull request (its head, its checks with a total by state, those
// that passed or were skipped folded away, its reviews and unresolved threads), or the empty state the read found, each in its own words. Drawn from the answer
// alone: the pane (`pr-pane.tsx`) asks for it, this draws it. Links to GitHub open in the browser.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { CheckMark } from "./check-mark.tsx";
import { countChecks } from "./checks.ts";
import type { Check, PrDetails, PrRead, PullRequestInfo, Review, Thread } from "./contract.ts";
import {
	Badge,
	Button,
	ChevronRightIcon,
	cn,
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	Empty,
	EmptyDescription,
	EmptyHeader,
	ErrorLine,
	RefreshCwIcon,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

/** What the body draws: a read's answer (or a failure's words), the folder it read, and Refresh. */
export type PrBodyProps = {
	readonly read:
		| { readonly kind: "ready"; readonly value: PrRead }
		| { readonly kind: "failed"; readonly error: string };
	readonly folder: string;
	readonly refreshing: boolean;
	readonly onRefresh: () => void;
	/** What the pane draws under a pull request's head (the watch control), given the pull request. */
	readonly control?: (pr: PullRequestInfo) => ReactNode;
};

/** The pane's body for one read (see the file's head). */
export function PrBody({ read, folder, refreshing, onRefresh, control }: PrBodyProps) {
	const { t } = useMessages(messages);
	const refresh = (
		<Button
			aria-busy={refreshing}
			aria-label={t(refreshing ? "refreshing" : "refresh")}
			className="text-muted-foreground"
			data-github-refresh=""
			disabled={refreshing}
			onClick={onRefresh}
			size="icon-sm"
			title={t("refresh")}
			variant="ghost"
		>
			<RefreshCwIcon className={cn(refreshing && "animate-spin")} />
		</Button>
	);
	return (
		<PaneFrame>
			{read.kind === "ready" && read.value.kind === "pr" ? (
				<PullRequestView control={control} pr={read.value.pr} refresh={refresh} />
			) : (
				<>
					<div className="flex justify-end">{refresh}</div>
					{read.kind === "failed" ? (
						<ErrorLine text={read.error} />
					) : (
						<Answer control={control} folder={folder} read={read.value} />
					)}
				</>
			)}
		</PaneFrame>
	);
}

/** The pane itself: one scrolling column. */
export function PaneFrame({ children }: { readonly children: ReactNode }) {
	return (
		<div className="contents" data-ui="github">
			<div className="flex h-full min-w-0 flex-col gap-5 overflow-auto p-4 font-sans text-sm text-foreground" data-github-pane="">
				{children}
			</div>
		</div>
	);
}

/** A read's answer: the pull request, or its empty state. */
function Answer({
	read,
	folder,
	control,
}: {
	readonly read: PrRead;
	readonly folder: string;
	readonly control: PrBodyProps["control"];
}) {
	const { t } = useMessages(messages);
	switch (read.kind) {
		case "pr":
			return <PullRequestView control={control} pr={read.pr} refresh={null} />;
		case "ghMissing":
			return <PaneNote kind={read.kind}>{t("ghMissing")}</PaneNote>;
		case "notSignedIn":
			return <PaneNote kind={read.kind}>{t("notSignedIn")}</PaneNote>;
		case "notRepository":
			return <PaneNote kind={read.kind}>{t("notRepository", folder)}</PaneNote>;
		case "noRemote":
			return <PaneNote kind={read.kind}>{t("noRemote")}</PaneNote>;
		case "noPullRequest":
			return (
				<PaneNote kind={read.kind}>
					{read.branch === "" ? t("noPullRequestDetached") : t("noPullRequest", read.branch)}
				</PaneNote>
			);
		case "failed":
			return (
				<div className="flex flex-col gap-1" data-github-empty="failed">
					<p>{t("failed")}</p>
					<p className={DETAIL}>{read.detail}</p>
				</div>
			);
	}
}

/** An empty state's line. */
export function PaneNote({ kind, children }: { readonly kind: string; readonly children: ReactNode }) {
	return (
		<Empty data-github-empty={kind}>
			<EmptyHeader>
				<EmptyDescription>{children}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	);
}

/** A link to GitHub, opened in the browser, in the text's own colour; plain text where gh gave no usable address. */
function External({ url, children }: { readonly url: string | null; readonly children: ReactNode }) {
	if (url === null) return <span className="min-w-0 wrap-anywhere">{children}</span>;
	return (
		<a
			className="min-w-0 rounded-sm underline-offset-4 outline-none wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring"
			href={url}
			rel="noreferrer noopener"
			target="_blank"
		>
			{children}
		</a>
	);
}

const NOTE = "text-xs text-pretty wrap-anywhere text-muted-foreground";
const DETAIL = "font-mono text-xs wrap-anywhere text-muted-foreground";
const LIST = "flex flex-col gap-2";
/** Short facts on one line, a dot between them. */
const FACTS = "flex flex-wrap gap-x-1.5 text-xs text-muted-foreground tabular-nums [&>*+*]:before:mr-1.5 [&>*+*]:before:text-muted-foreground [&>*+*]:before:content-['·']";
/** GitHub's colours, as the sidebar's pull requests have them. */
const STATES: Record<PullRequestInfo["state"], string> = {
	open: "bg-success/12 text-success",
	draft: "bg-muted text-muted-foreground",
	merged: "bg-[color-mix(in_srgb,light-dark(#8250df,#ab9df2)_14%,transparent)] text-[light-dark(#8250df,#ab9df2)]",
	closed: "bg-destructive/12 text-destructive",
};

/** A part of the pane under its heading, a count beside it where there is one. */
function Section({ title, count, children, ...data }: { readonly title: string; readonly count?: number; readonly children: ReactNode }) {
	return (
		<section className="flex min-w-0 flex-col gap-2 border-t pt-4" {...data}>
			<h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
				{title}
				{count === undefined || count === 0 ? null : <span className="font-normal tabular-nums opacity-70">{count}</span>}
			</h3>
			{children}
		</section>
	);
}

/** The words of a pull request's state. */
function useStateWords() {
	const { t } = useMessages(messages);
	return {
		state: (pr: PullRequestInfo) =>
			pr.state === "open"
				? t("stateOpen")
				: pr.state === "draft"
					? t("stateDraft")
					: pr.state === "merged"
						? t("stateMerged")
						: t("stateClosed"),
		mergeable: (pr: PullRequestInfo) =>
			pr.mergeable === "mergeable"
				? t("mergeable")
				: pr.mergeable === "conflicting"
					? t("conflicting")
					: t("mergeUnknown"),
		review: (pr: PullRequestInfo) =>
			pr.review === "approved"
				? t("reviewApproved")
				: pr.review === "changesRequested"
					? t("reviewChanges")
					: pr.review === "reviewRequired"
						? t("reviewRequired")
						: t("reviewNone"),
	};
}

/** A pull request: its head (state, branches, Refresh, title, what stands in its way), its checks, its reviews and threads. */
function PullRequestView({
	pr,
	control,
	refresh,
}: {
	readonly pr: PullRequestInfo;
	readonly control: PrBodyProps["control"];
	readonly refresh: ReactNode;
}) {
	const { t } = useMessages(messages);
	const words = useStateWords();
	return (
		<>
			<div className="flex min-w-0 flex-col gap-2" data-github-pr={pr.number}>
				<div className="flex min-w-0 items-center gap-2">
					<Badge className={STATES[pr.state]} data-github-state={pr.state}>
						{words.state(pr)}
					</Badge>
					<span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={t("branches", pr.head, pr.base)}>
						{t("branches", pr.head, pr.base)}
					</span>
					{refresh}
				</div>
				<h2 className="text-base leading-snug font-medium text-pretty">
					<External url={pr.url}>
						<span className="font-normal text-muted-foreground tabular-nums">#{pr.number}</span> {pr.title}
					</External>
				</h2>
				<div className={FACTS}>
					<span className={cn(pr.mergeable === "conflicting" && "text-destructive")} data-github-mergeable={pr.mergeable}>
						{words.mergeable(pr)}
					</span>
					<span
						className={cn(pr.review === "approved" && "text-success", pr.review === "changesRequested" && "text-destructive")}
						data-github-review={pr.review}
					>
						{words.review(pr)}
					</span>
				</div>
				{control?.(pr)}
			</div>
			<Checks checks={pr.checks} />
			<Details details={pr.details} />
		</>
	);
}

/** The checks: a total by state, those failing and running listed, those passed and skipped folded away. */
function Checks({ checks }: { readonly checks: readonly Check[] }) {
	const { t } = useMessages(messages);
	const counts = countChecks(checks);
	const of = (state: Check["state"]) => checks.filter((check) => check.state === state);
	const pressing = [...of("fail"), ...of("running")];
	return (
		<Section data-github-checks="" title={t("checks")}>
			{checks.length === 0 ? (
				<p className={NOTE}>{t("noChecks")}</p>
			) : (
				<>
					<div className={FACTS} data-github-checks-total="">
						{counts.failing > 0 ? <span className="text-destructive">{t("countFailing", counts.failing)}</span> : null}
						{counts.running > 0 ? (
							<span className="text-warning">{t("countRunning", counts.running)}</span>
						) : null}
						{counts.passing > 0 ? <span className="text-success">{t("countPassing", counts.passing)}</span> : null}
						{counts.skipped > 0 ? <span>{t("countSkipped", counts.skipped)}</span> : null}
					</div>
					{pressing.length === 0 ? null : <CheckList checks={pressing} />}
					<Folded checks={of("pass")} words={t("countPassing", counts.passing)} />
					<Folded checks={of("skipped")} words={t("countSkipped", counts.skipped)} />
				</>
			)}
		</Section>
	);
}

/** Checks of one state behind their count, opened by a click: they ask nothing of the reader. */
function Folded({ checks, words }: { readonly checks: readonly Check[]; readonly words: string }) {
	if (checks.length === 0) return null;
	return (
		<Collapsible>
			<CollapsibleTrigger asChild>
				<Button className="group/fold -ml-2 font-normal text-muted-foreground" size="xs" variant="ghost">
					<ChevronRightIcon className="transition-transform duration-150 ease-out group-data-[state=open]/fold:rotate-90" data-icon="inline-start" />
					{words}
				</Button>
			</CollapsibleTrigger>
			<CollapsibleContent className="pt-1.5">
				<CheckList checks={checks} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** A list of checks, each its state's mark and its name, linked to its run. */
function CheckList({ checks }: { readonly checks: readonly Check[] }) {
	const { t } = useMessages(messages);
	const words = { pass: t("checkPass"), fail: t("checkFail"), running: t("checkRunning"), skipped: t("checkSkipped") };
	return (
		<ul className={LIST}>
			{checks.map((check, at) => (
				<li className="flex min-w-0 items-start gap-2" data-github-check={check.state} key={`${at}:${check.name}`}>
					<span className="flex h-lh items-center">
						<CheckMark mark={check.state} />
						<span className="sr-only">{words[check.state]}</span>
					</span>
					<External url={check.url}>
						<CheckName name={check.name} />
					</External>
				</li>
			))}
		</ul>
	);
}

/** A check's name as GitHub joins it (`workflow / job / step`): its last part stands out, the parts before it quiet. */
function CheckName({ name }: { readonly name: string }) {
	const parts = name.split(" / ");
	const last = parts.pop();
	return (
		<>
			{parts.length === 0 ? null : <span className="text-muted-foreground">{parts.join(" / ")} / </span>}
			{last}
		</>
	);
}

/** The reviews and unresolved threads, or why they could not be read. */
function Details({ details }: { readonly details: PrDetails }) {
	const { t } = useMessages(messages);
	if (details.kind === "skipped") return null;
	if (details.kind === "failed")
		return (
			<div className="flex flex-col gap-1 border-t pt-4" data-github-details="failed">
				<p>{t("detailsFailed")}</p>
				<p className={DETAIL}>{details.detail}</p>
			</div>
		);
	return (
		<>
			<Section count={details.reviews.length} data-github-reviews="" title={t("reviews")}>
				{details.reviews.length === 0 ? (
					<p className={NOTE}>{t("noReviews")}</p>
				) : (
					<ul className={LIST}>
						{details.reviews.map((review, at) => (
							<ReviewRow key={`${at}:${review.author}`} review={review} />
						))}
					</ul>
				)}
				{details.reviewsMore ? <p className={NOTE}>{t("moreOnGitHub")}</p> : null}
			</Section>
			<Section count={details.threads.length} data-github-threads="" title={t("threads")}>
				{details.threads.length === 0 ? (
					<p className={NOTE}>{t("noThreads")}</p>
				) : (
					<ul className={LIST}>
						{details.threads.map((thread, at) => (
							<ThreadRow key={`${at}:${thread.path}`} thread={thread} />
						))}
					</ul>
				)}
				{details.threadsMore ? <p className={NOTE}>{t("moreOnGitHub")}</p> : null}
			</Section>
		</>
	);
}

/** A review: who and their verdict, linked; the start of what it says. */
function ReviewRow({ review }: { readonly review: Review }) {
	const { t } = useMessages(messages);
	const verdict =
		review.state === "approved"
			? t("reviewStateApproved")
			: review.state === "changesRequested"
				? t("reviewStateChanges")
				: review.state === "commented"
					? t("reviewStateCommented")
					: t("reviewStateDismissed");
	return (
		<li className="flex min-w-0 flex-col gap-0.5" data-github-review-row={review.state}>
			<External url={review.url}>
				{review.author}{" "}
				<span className={cn("text-muted-foreground", review.state === "approved" && "text-success", review.state === "changesRequested" && "text-destructive")}>
					{verdict}
				</span>
			</External>
			{review.excerpt === "" ? null : <p className={NOTE}>{review.excerpt}</p>}
		</li>
	);
}

/** An unresolved thread: where it is, linked; who started it and the start of what they said. */
function ThreadRow({ thread }: { readonly thread: Thread }) {
	const { t } = useMessages(messages);
	const where = thread.line === null ? thread.path : `${thread.path}:${thread.line}`;
	return (
		<li className="flex min-w-0 flex-col gap-0.5" data-github-thread="">
			<External url={thread.url}>
				<span className="font-mono text-xs">{where}</span>
			</External>
			<p className={NOTE}>
				{thread.author}
				{thread.outdated ? ` · ${t("outdated")}` : ""}
			</p>
			{thread.excerpt === "" ? null : <p className="text-sm text-pretty wrap-anywhere">{thread.excerpt}</p>}
		</li>
	);
}
