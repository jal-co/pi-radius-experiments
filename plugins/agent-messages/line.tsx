// One message between agents: a line that says what it is, whose it is and what it says, and the whole of it below once
// pressed. A received and a sent message are the same line.
import { CodeText, useLinks } from "@earendil-works/pi-roam/v1/web";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ReactNode, type Ref, useState } from "react";
import { ArrowUpIcon, Button, ChevronRightIcon, cn, Collapsible, CollapsibleContent, CollapsibleTrigger } from "./kit/kit.js";
import { linkText, pieces, type Piece, runs } from "./parse.ts";

const IN_CODING = { kind: "app", app: CodingApp } as const;

export type Tone = "quiet" | "good" | "needs";

const DOT: Record<Tone, string> = { quiet: "bg-foreground/25", good: "bg-success", needs: "bg-warning" };

const PRESS = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Line(props: {
	readonly tone: Tone;
	readonly sent?: boolean;
	readonly word: string;
	readonly name: string;
	readonly nameRef?: Ref<HTMLSpanElement>;
	readonly summary: string;
	readonly end?: string | undefined;
	readonly open: boolean;
	readonly onOpen: (open: boolean) => void;
	readonly children: ReactNode;
}) {
	const { tone, sent = false, word, name, nameRef, summary, end, open, onOpen, children } = props;
	const needs = tone === "needs";
	return (
		<Collapsible open={open} onOpenChange={onOpen} className={cn("@container text-sm", needs && "rounded-xl border bg-card px-3 py-1")}>
			<CollapsibleTrigger className={cn("group/line flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md text-start pointer-coarse:min-h-11", PRESS)}>
				<span aria-hidden className="flex size-3.5 flex-none items-center justify-center">
					{sent ? <ArrowUpIcon className="size-3.5 text-muted-foreground" /> : <span className={cn("size-[7px] rounded-full", DOT[tone])} />}
				</span>
				<span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 @lg:flex-nowrap">
					<span className={cn("flex-none", needs ? "text-warning" : "text-muted-foreground")}>{word}</span>
					<span ref={nameRef} className={cn("min-w-0 flex-1 truncate @lg:max-w-[45%] @lg:flex-initial", needs ? "font-medium" : "text-foreground/80")}>{name}</span>
					{open || summary === "" ? null : <span className="w-full min-w-0 truncate text-muted-foreground @lg:w-auto @lg:flex-1">{summary}</span>}
				</span>
				{end && <span className="flex-none self-start pt-1.5 text-xs leading-5 text-muted-foreground tabular-nums pointer-coarse:pt-3">{end}</span>}
				<ChevronRightIcon aria-hidden className={cn("size-3.5 flex-none text-muted-foreground transition-[rotate,opacity] duration-150 ease-out", open ? "rotate-90" : "opacity-50 group-hover/line:opacity-100 group-focus-visible/line:opacity-100")} />
			</CollapsibleTrigger>
			<CollapsibleContent className="flex flex-col gap-2 pt-0.5 pb-2 ps-5.5 select-text data-[state=closed]:hidden">{children}</CollapsibleContent>
		</Collapsible>
	);
}

/** The buttons under a message: to its session, to its pull request, and its text as it was sent. */
export function Acts({ session, pull, children }: { readonly session?: string | undefined; readonly pull?: string | undefined; readonly children?: ReactNode }) {
	const links = useLinks();
	if (session === undefined && pull === undefined && !children) return null;
	return (
		<div className="-ms-2 flex flex-wrap gap-1 text-muted-foreground">
			{session && (
				<Button asChild size="xs" variant="ghost">
					<a href={links.href({ kind: "workspace", workspace: session as WorkspaceId }, IN_CODING)}>Open chat</a>
				</Button>
			)}
			{pull && (
				<Button asChild size="xs" variant="ghost">
					<a href={pull} target="_blank" rel="noreferrer">{linkText(pull)}</a>
				</Button>
			)}
			{children}
		</div>
	);
}

/** A message's words, its code folded; `raw`: the text as it was sent. */
export function Body({ text, raw = false }: { readonly text: string; readonly raw?: boolean }) {
	if (raw) return <pre className="font-mono text-xs leading-[18px] wrap-anywhere whitespace-pre-wrap text-muted-foreground">{text}</pre>;
	return pieces(text).map((piece, at) =>
		piece.kind === "code" ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: a message's pieces do not change.
			<Code key={at} piece={piece} />
		) : (
			// biome-ignore lint/suspicious/noArrayIndexKey: a message's pieces do not change.
			<p key={at} className="max-w-[72ch] text-pretty wrap-anywhere whitespace-pre-wrap">
				{runs(piece.text).map(({ text: words, as: As, href }, run) => {
					const key = `${run}`;
					if (href) return <a key={key} href={href} target="_blank" rel="noreferrer" className={cn("rounded-sm underline decoration-foreground/30 underline-offset-3 hover:decoration-current", PRESS)}>{words}</a>;
					if (As === "code") return <code key={key} className="rounded-sm bg-muted px-1 py-px font-mono text-xs">{words}</code>;
					return As ? <As key={key} className="font-medium">{words}</As> : words;
				})}
			</p>
		),
	);
}

function Code({ piece }: { readonly piece: Extract<Piece, { kind: "code" }> }) {
	const [open, setOpen] = useState(false);
	return (
		<Collapsible open={open} onOpenChange={setOpen} className="max-w-[80ch] overflow-hidden rounded-lg bg-muted/60">
			<CollapsibleTrigger className={cn("flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-start font-mono text-xs pointer-coarse:min-h-11 focus-visible:ring-inset", PRESS)}>
				<span className="flex-none">{piece.mark && <span className="text-muted-foreground">{piece.mark} </span>}{piece.name}</span>
				<span className="min-w-0 flex-1 truncate text-muted-foreground">{open ? "" : piece.about}</span>
				<ChevronRightIcon aria-hidden className={cn("size-3.5 flex-none text-muted-foreground transition-[rotate] duration-150 ease-out", open && "rotate-90")} />
			</CollapsibleTrigger>
			<CollapsibleContent>
				<pre className="max-h-96 overflow-auto px-2.5 pb-2.5 font-mono text-xs leading-[18px] wrap-anywhere whitespace-pre-wrap">
					<CodeText code={piece.code} language={piece.language} />
				</pre>
			</CollapsibleContent>
		</Collapsible>
	);
}
