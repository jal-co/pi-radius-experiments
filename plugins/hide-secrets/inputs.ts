// Hides secrets in what comes into a conversation, before it is stored. Pi Roam has no hook for that: this wraps the
// `submit` and `admit` of the conversations its open harness hands out, which every message passes (a person's with its
// mentions, another agent's, a plugin's).

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import { inputMentions, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { Conversation, SubmissionDraft } from "@earendil-works/pi-roam/v1/worker";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import type { Hider } from "./detect.ts";

type Placed = { readonly at: number; readonly end: number };

/** `text` hidden between its mentions, and the mentions where they stand in it now. */
export function hideSaid<M extends Placed>(hider: Hider, text: string, mentions: readonly M[]) {
	let out = "";
	let from = 0;
	const moved: M[] = [];
	for (const mention of mentions) {
		out += hider.text(text.slice(from, mention.at), "all");
		const at = out.length;
		out += text.slice(mention.at, mention.end);
		moved.push({ ...mention, at, end: out.length });
		from = mention.end;
	}
	return { text: out + hider.text(text.slice(from), "all"), mentions: moved };
}

type Data = { readonly said?: unknown; readonly mentions?: unknown };

/** `draft` with every secret in its message and its entry hidden. */
export function hideDraft(hider: Hider, draft: SubmissionDraft): SubmissionDraft {
	if (draft.type === "continue") return draft;
	if (draft.type === "write") {
		const data = draft.entry.data as Data | null | undefined;
		// A chat message between people: its mentions stand in `said`.
		if (typeof data?.said === "string" && Array.isArray(data.mentions)) {
			const { text, mentions } = hideSaid(hider, data.said, data.mentions as Placed[]);
			return { ...draft, entry: { ...draft.entry, data: { ...data, said: text, mentions } } } as SubmissionDraft;
		}
		return { ...draft, entry: hider.json(draft.entry, "all") };
	}
	const sent = inputMentions(draft.entry);
	if (sent.length === 0 || typeof draft.content === "string") return hider.json(draft, "all");
	const [said] = saidParts(draft.content, draft.entry);
	if (said?.type !== "text") return hider.json(draft, "all");
	const { text, mentions } = hideSaid(hider, said.text, sent);
	return {
		...draft,
		content: draft.content.map((part) => (part === said ? { ...part, text } : hider.json(part, "all"))),
		entry: { ...draft.entry, data: { ...(draft.entry!.data as object), mentions } },
	} as SubmissionDraft;
}

/** The harness's own method, kept on the one that took its place: a reload wraps that again, never a wrapper. */
const ORIGINAL = Symbol.for("jalco.hide-secrets.original");
type Find = OpenHarness["durable"]["conversation"] & { [ORIGINAL]?: Find };

/** Wraps `open`'s conversations; `ready` is waited for before a message is hidden. Throws when Pi Roam changed its shape. */
export function wrapInputs(open: OpenHarness, hider: Hider, ready: (context: Context) => Promise<void>): void {
	const durable = open.durable as { conversation: Find };
	const find: Find | undefined = durable.conversation?.[ORIGINAL] ?? durable.conversation;
	if (typeof find !== "function") throw new Error("the harness gives no conversations to wrap");
	const wrapped: Find = async (id, context) => {
		const conversation = await find.call(durable, id, context);
		if (conversation !== undefined) wrapConversation(conversation, hider, ready);
		return conversation;
	};
	wrapped[ORIGINAL] = find;
	durable.conversation = wrapped;
	if (durable.conversation !== wrapped) throw new Error("the harness's conversations can't be wrapped");
}

function wrapConversation(conversation: Conversation, hider: Hider, ready: (context: Context) => Promise<void>): void {
	const own = conversation as { -readonly [K in "submit" | "admit"]: Conversation[K] };
	const submit = conversation.submit.bind(conversation);
	const admit = conversation.admit.bind(conversation);
	own.submit = async (draft, context) => {
		await ready(context);
		return submit(hidden(hider, draft), context);
	};
	own.admit = (tx, draft) => admit(tx, hidden(hider, draft));
}

/** A message that can't be hidden is refused, never stored as it came. */
function hidden(hider: Hider, draft: SubmissionDraft): SubmissionDraft {
	try {
		return hideDraft(hider, draft);
	} catch {
		reportError("hide-secrets", new Error("a message could not be checked for secrets"));
		throw new Error("hide-secrets: the message could not be checked for secrets, so it was not sent");
	}
}
