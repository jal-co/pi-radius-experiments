// A message another session's agent sent, in place of the transcript's bubble. Pi Roam offers its sender line for
// replacing, not the message, so the line reads the words that stand beside it, and `messages.css` hides those and the
// bubble. Everyone else's sender line is Pi's own (`sender.tsx`).
import { inputAuthor, saidParts, type ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type EntryRecord, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import type { MessageSender, SenderLineProps } from "@earendil-works/pi-roam/v1/web/transcript";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, ChevronRightIcon, cn } from "./kit/kit.js";
import { Acts, Body, Line, type Tone } from "./line.tsx";
import { openAll, useNeighbours } from "./neighbours.ts";
import { type Kind, needsYou, read } from "./parse.ts";
import { PiSender } from "./sender.tsx";

const WORDS: Record<Kind, string> = {
	ready: "Ready for review",
	stuck: "Needs you",
	merge: "Ready to merge",
	merged: "Merged",
	closed: "Closed",
	task: "Task",
	request: "Request",
	reply: "Reply",
	update: "Update",
	message: "Message",
};

const toneOf = (kind: Kind): Tone => (needsYou(kind) ? "needs" : kind === "ready" || kind === "merged" ? "good" : "quiet");

/** Which messages a person opened or closed, by place, while the page is open: a row scrolled far away is drawn anew. */
const choices = new Map<string, boolean>();

/** What the transcript drew beside the sender line. */
type Beside = { readonly text: string; readonly end: string; readonly row: string; readonly conversation: string | null; readonly place: string };

/** The words beside `line`; none where another plugin draws the message's body. */
function beside(line: HTMLElement): Beside | undefined {
	const bubble = line.parentElement;
	if (bubble === null || bubble.querySelector("[data-transcript-drawn]") !== null) return undefined;
	const words = [...bubble.querySelectorAll("p, blockquote")].filter((each) => !line.contains(each)).map((each) => each.textContent);
	const time = bubble.querySelector(":scope > :not([data-agent-line]) time");
	const end = time ?? bubble.querySelector("[data-transcript-note]");
	const row = line.closest("[data-row-key]")?.getAttribute("data-row-key") ?? "";
	const conversation = line.closest("[data-transcript]")?.getAttribute("data-transcript") ?? null;
	return { text: words.join("\n"), end: end?.textContent ?? "", row, conversation, place: `${conversation}:${row}:${time?.getAttribute("datetime")}` };
}

export function AgentSenderLine({ sender }: SenderLineProps) {
	// Another session's agent, and the Command board's news; people, subagents and other plugins stay Pi's.
	return sender.kind === "agent" || sender.kind === "plugin" ? <Received sender={sender} /> : <PiSender sender={sender} />;
}

function Received({ sender }: { readonly sender: Extract<MessageSender, { kind: "agent" | "plugin" }> }) {
	const line = useRef<HTMLDivElement>(null);
	const label = useRef<HTMLSpanElement>(null);
	const [found, setFound] = useState<Beside | null>();
	useLayoutEffect(() => setFound(beside(line.current!) ?? null), []);
	const said = found ? read(found.text) : undefined;
	const ours = said !== undefined && (sender.kind === "agent" || said.task !== undefined);
	const name = said?.task ?? (sender.kind === "agent" ? (sender.title ?? "Agent") : sender.name);
	const quiet = said !== undefined && !needsYou(said.kind);
	const tone = said === undefined ? "quiet" : toneOf(said.kind);

	const [choice, setChoice] = useState<boolean>();
	const open = choice ?? choices.get(found?.place ?? "") ?? !quiet;
	const choose = (next: boolean) => {
		choices.set(found!.place, next);
		setChoice(next);
	};
	const near = useNeighbours(line, `${ours}:${quiet}:${found?.place}`);
	useLayoutEffect(() => {
		if (!ours) return;
		// The message is named by its sender: the transcript labels it with an id its own sender line would carry.
		const article = line.current?.closest("article");
		const id = article?.getAttribute("aria-labelledby");
		if (id && label.current) label.current.id = id;
	});
	// A link to this message (a search's hit) shows it whole.
	useEffect(() => {
		const row = line.current?.closest("[data-row-key]");
		if (!row) return;
		const reveal = () => row.hasAttribute("data-reveal-entry") && setChoice(true);
		reveal();
		const watch = new MutationObserver(reveal);
		watch.observe(row, { attributeFilter: ["data-reveal-entry"] });
		return () => watch.disconnect();
	}, []);

	if (!ours) return <div ref={line} data-agent-sender=""><PiSender sender={sender} /></div>;
	const folded = near !== undefined && !near.open;
	return (
		<div
			ref={line}
			data-ui="messages"
			data-agent-line={quiet ? "quiet" : "needs"}
			data-tone={tone}
			data-from={name}
			data-at={found!.end}
			data-folded={folded && !near.first ? "" : undefined}
		>
			{near?.first && <Several near={near} open={near.open} end={found!.end} />}
			{folded ? null : (
				<Line tone={tone} word={WORDS[said.kind]} name={name} nameRef={label} summary={said.summary} end={found!.end} open={open} onOpen={choose}>
					<Whole found={found!} title={sender.kind === "agent" ? sender.title : undefined} />
				</Line>
			)}
		</div>
	);
}

/** The line that speaks for messages that arrived one after another. */
function Several({ near, open, end }: { readonly near: NonNullable<ReturnType<typeof useNeighbours>>; readonly open: boolean; readonly end: string }) {
	const names = [...new Set(near.names)];
	return (
		<button
			type="button"
			aria-expanded={open}
			onClick={() => openAll(near.key, !open)}
			className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md text-start text-[13px] leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
		>
			<span aria-hidden className="flex size-3 flex-none items-center justify-center"><span className={cn("size-[7px] rounded-full", near.good > 0 ? "bg-success" : "bg-foreground/25")} /></span>
			<span className="flex-none text-muted-foreground">{near.names.length} messages</span>
			<span className="min-w-0 flex-1 truncate font-medium">{names.join(", ")}</span>
			<span className="flex-none text-xs text-muted-foreground tabular-nums">{end}</span>
			<ChevronRightIcon aria-hidden className={cn("size-3.5 flex-none text-muted-foreground transition-[rotate] duration-150 ease-out", open && "rotate-90")} />
		</button>
	);
}

const NONE = [] as const;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The session the page is at, by its address (`/w/<pi>/…/<session>`): a transcript doesn't say whose it is. */
function sessionHere(): string | undefined {
	const [w, ...path] = location.pathname.split("/").filter(Boolean);
	const end = path.findIndex((each) => !ID.test(each));
	return w === "w" ? path.slice(0, end === -1 ? undefined : end).at(-1) : undefined;
}

/**
 * The whole message. The page holds its words; its entry has them as they were sent (a quote's marks too) and says
 * which session sent it. Read once it opens, and taken only where it is this sender's: else the page's words stand.
 */
function Whole({ found, title }: { readonly found: Beside; readonly title: string | undefined }) {
	const entry = Number(/^e:(\d+)$/.exec(found.row)?.[1]);
	const session = sessionHere();
	const known = Number.isInteger(entry) && session !== undefined && found.conversation !== null;
	const hold = useHeld(AgentConversation, known ? { session: session as SessionId, conversation: found.conversation as ConversationKey } : undefined, NONE);
	const reads = hold.kind === "ready" ? hold.held.can.read : undefined;
	const action = useAction();
	const [sent, setSent] = useState<{ readonly text: string; readonly session: string }>();
	const asked = useRef(false);
	useEffect(() => {
		if (reads === undefined || asked.current) return;
		asked.current = true;
		void action
			.run((ctx) => reads.entries({ minEntry: entry as never, maxEntry: entry as never, limit: 1 }, ctx))
			.then((result) => {
				if (result.kind !== "done") return;
				const record = result.value.items[0] as EntryRecord | undefined;
				const author = inputAuthor(record);
				if (record === undefined || author?.kind !== "agent" || author.name !== title) return;
				const content = record.model?.[0]?.content;
				if (!Array.isArray(content)) return;
				const text = saidParts(content as { type: string; text?: string }[], record).flatMap((part) => part.text ?? []).join("\n\n");
				setSent({ text, session: author.session });
			});
	}, [reads, action, entry, title]);
	const [raw, setRaw] = useState(false);
	const text = sent?.text ?? found.text;
	const said = read(text);
	return (
		<>
			<Body raw={raw} text={raw ? text : said.body || said.summary || "No note."} />
			<Acts session={said.session ?? sent?.session} pull={said.pull}>
				<Button size="xs" variant="ghost" aria-pressed={raw} onClick={() => setRaw(!raw)}>{raw ? "Formatted" : "As sent"}</Button>
			</Acts>
		</>
	);
}
