// What this session's agent sent another one, as the line the other side reads. Pi Roam keeps the first 200 characters
// of a script's calls, so a longer message ends there and its step has the rest.
import { agentMessagesPlugin } from "./plugin.ts";
import type { FacetSelf, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { type CardCall, type ItemCall, StepsPane, toolCard, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useRef, useState } from "react";
import { Button } from "./kit/kit.js";
import { Acts, Body, Line } from "./line.tsx";
import { type Kind, read, sentOf } from "./parse.ts";
import { FOLLOW_UP, REPORT, SEND } from "./tools.ts";

export const messages = agentMessagesPlugin.messages({
	en: {
		sent: "Messaged another session",
		sending: "Messaging another session",
		followed: "Followed up on a task",
		following: "Following up on a task",
		reported: "Reported to Command",
		reporting: "Reporting to Command",
	},
});

const WORDS: Partial<Record<Kind, string>> = { request: "Sent request", reply: "Sent reply", update: "Sent update", task: "Sent task" };

export function sentCards(self: FacetSelf): void {
	const card = (tool: string, done: "sent" | "followed" | "reported", running: "sending" | "following" | "reporting", standalone: true | ((args: CardCall["args"]) => boolean), item: typeof Sent) =>
		toolCard(self, tool, {
			describe: () => ({ kind: "agent", verb: messages.message(done) }),
			running: () => ({ kind: "agent", verb: messages.message(running) }),
			description: (call) => read(sentOf(call.args, tool === REPORT ? "note" : "message").text).summary || undefined,
			standalone,
			item,
		});
	card(SEND, "sent", "sending", true, Sent);
	card(FOLLOW_UP, "followed", "following", true, Sent);
	// Progress notes reach nobody but the board: they stay steps.
	card(REPORT, "reported", "reporting", (args) => {
		const { done, blocked } = sentOf(args, "note");
		return done || blocked;
	}, Reported);
}

function Sent({ call }: { readonly call: ItemCall }) {
	const { session, text, cut } = sentOf(call.args, "message");
	const said = read(text);
	const hold = useWorkspace(session as WorkspaceId, ["info"]);
	const name = hold.kind === "ready" ? hold.held.data.info.name : "another session";
	return <SentLine call={call} cut={cut} name={name} session={session} summary={said.summary} text={said.body} word={call.name === FOLLOW_UP ? "Sent follow-up" : (WORDS[said.kind] ?? "Sent message")} />;
}

function Reported({ call }: { readonly call: ItemCall }) {
	const { text, cut, blocked } = sentOf(call.args, "note");
	return <SentLine call={call} cut={cut} name="Command" summary={read(text).summary} text={text} word={blocked ? "Reported stuck" : "Reported ready"} />;
}

function SentLine(props: { readonly call: ItemCall; readonly word: string; readonly name: string; readonly summary: string; readonly text: string; readonly cut: boolean; readonly session?: string | undefined }) {
	const { call, word, name, summary, text, cut, session } = props;
	const [open, setOpen] = useState(false);
	const line = useRef<HTMLDivElement>(null);
	const side = useSessionSide();
	// A script's call is `<the script's call>/c<n>`: its step is the script's.
	const step = "toolCall" in call && typeof call.toolCall === "string" ? call.toolCall.replace(/\/c\d+$/, "") : undefined;
	const whole = () => {
		const conversation = line.current?.closest("[data-transcript]")?.getAttribute("data-transcript");
		if (conversation && step) side?.open(StepsPane, { conversation: conversation as ConversationKey, run: step, step });
	};
	return (
		<div ref={line} data-ui="messages" data-agent-line="sent">
			<Line sent tone="quiet" word={word} name={name} summary={summary} open={open} onOpen={setOpen}>
				<Body text={`${text || "No note."}${cut ? "…" : ""}`} />
				<Acts session={session}>
					{cut && side && step ? <Button size="xs" variant="ghost" onClick={whole}>Full message</Button> : null}
				</Acts>
			</Line>
		</div>
	);
}
