// The gate on a session's worker, in every conversation: before a tool runs a command one of the rules is about, a small
// model compares it with what people asked for. It runs when they did, goes back to the agent when it breaks one of
// their wishes, and otherwise the call waits for a person (after the approvals recipe in Pi Roam's docs). A gate that
// can't decide asks; one that can't read its rules refuses.
//
// A parked call runs its gate again from the top on every wake, so what was asked is kept in the call's task (a memo),
// and an answer counts only for the very command a person read.

import { type Context, contribute, defineFacet, type JsonValue, type RequestId, reportError, type SessionId, SessionRequestWrites } from "@earendil-works/pi-roam/v1";
import { conversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	chord,
	defineExtension,
	type HookApi,
	hook,
	RequestSettled,
	type RequestSettledValue,
	raiseAsAgents,
	ToolTask,
	WorkerRuntime,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { slopIn } from "./anti-slop.ts";
import { COMMAND_MAX, RunCommand } from "./contract.ts";
import { guardrailsPlugin } from "./plugin.ts";
import { answerOf, type Evidence, evidenceOf, fitting, standing, type Verdict } from "./review.ts";
import { reviewerOf } from "./reviewer.ts";
import { type Config, commandOf, readConfig, ruleFor } from "./rules.ts";

type Asked = { readonly request: RequestId; readonly command: string };

const ASKED = guardrailsPlugin.id("asked");
const WHY_MAX = 1_000;
/** Read back at most this many entries, a page at a time. */
const PAGE = 200;
const PAGES = 15;
const ANSWERS = 50;

export default defineFacet((host) => {
	contribute(host, guardrailsPlugin.id("gate"), (self) => {
		const harness = self.registry(SessionHarness);
		const session = self.registry(WorkerRuntime).value.session;
		const review = reviewerOf(self);
		/** What people answered since this worker started. Lost with it: then they are asked once more. */
		const answers = new Map<ConversationId, Evidence[]>();
		const heard = (conversation: ConversationId, said: Evidence) => answers.set(conversation, [...(answers.get(conversation) ?? []), said].slice(-ANSWERS));

		self.contribute(HarnessPlugins, [
			defineExtension({
				name: guardrailsPlugin.id("gate"),
				hooks: [
					hook(ToolTask, {
						beforeTool: async (call, api, context) => {
							const command = commandOf(call.name, call.arguments);
							if (command === undefined) return undefined;
							const asked = await api.memo<Asked>(ASKED, context);
							if (asked !== undefined) {
								if (asked.command !== command) return { block: "The command changed after a person was asked about it." };
								const settled = await api.readSignal(RequestSettled, asked.request, context);
								if (settled?.kind !== "value") return waitFor(asked.request);
								if (!allowed(settled.value)) return { block: refusal(settled.value.status) };
								heard(api.conversationId, { source: "user", text: `The person was shown this command and allowed it once: ${command}` });
								return undefined;
							}

							let config: Config;
							try {
								config = await readConfig();
							} catch (error) {
								return { block: `Guardrails can't read its rules, so no command runs: ${textOf(error)}. Tell the person.` };
							}
							if (!config.enabled) return undefined;
							const rule = ruleFor(command, config.rules);
							if (rule?.level === "convention") return { block: `${rule.label}: ${rule.message}` };
							const open = harness.value;
							const folder = open?.locations.value[conversationKey(api.conversationId)]?.folder ?? "";
							const slop = await slopIn(command, folder).catch(() => undefined);
							if (slop !== undefined) return { block: slop };
							if (rule === undefined) return undefined;
							if (command.length > COMMAND_MAX) return { block: `${rule.label}: this command is too long to show a person whole. Put its long text in a file first.` };

							let verdict: Verdict;
							try {
								const evidence = [...standing(folder), ...fitting(await said(api, open, context)), ...(answers.get(api.conversationId) ?? [])];
								verdict = await review(config, evidence, { tool: call.name, command, folder, gate: rule.label }, api, context);
							} catch (error) {
								context.abortSignal?.throwIfAborted();
								verdict = { decision: "ask_user", reason: `The check didn't work, so it's yours to decide (${textOf(error)}).` };
							}
							if (verdict.decision === "approve") return undefined;
							if (verdict.decision === "revise") return { block: `${rule.label}: ${verdict.reason} Change the command and try again.` };

							const gated = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
							const input = { command, gate: rule.label, folder };
							const receipt = await raiseAsAgents(RunCommand, { input, why: verdict.reason.slice(0, WHY_MAX) }, withRequestInvocation(gated, context));
							await api.memo<Asked>(ASKED, { request: receipt.request, command }, context);
							if (receipt.status !== "open" && receipt.status !== "resolved") return { block: refusal(receipt.status) };
							return waitFor(receipt.request);
						},
						afterTool: async (call, result, api, context) => {
							// Ended while it waited (a Stop): nobody is asked any more.
							const asked = commandOf(call.name, call.arguments) === undefined ? undefined : await api.memo<Asked>(ASKED, context);
							if (asked !== undefined && (await api.readSignal(RequestSettled, asked.request, context)) === undefined) await withdraw(session, asked.request, context);
							const answer = answerOf(call.name, call.arguments, result.structuredOutput);
							if (answer !== undefined) heard(api.conversationId, answer);
							return undefined;
						},
					}),
				],
			}),
		]);
	});
});

const waitFor = (request: RequestId) => ({ sleep: { signals: [RequestSettled.key(request)] } });

function allowed({ status, result }: RequestSettledValue): boolean {
	return status === "resolved" && isYes(result);
}

function isYes(result: JsonValue | undefined): boolean {
	return typeof result === "object" && result !== null && "allow" in result && result.allow === true;
}

function refusal(status: string): string {
	if (status === "expired") return "Nobody allowed this command in time. Don't try another way to do the same; go on without it or ask.";
	if (status === "closed") return "The question about this command was closed, so it didn't run.";
	return "A person said not to run this command. Don't try another way to do the same; go on without it or ask what they want.";
}

async function withdraw(session: SessionId, request: RequestId, context: Context): Promise<void> {
	try {
		await chord(async (ctx) => (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx), context);
	} catch (error) {
		reportError("guardrails: a question nobody waits for stays open", error);
	}
}

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The conversation's evidence, newest first. A subagent hears from its main agent, never from a person, so what was said
 * to the agent that wrote to it comes after its own.
 */
async function said(api: HookApi, open: OpenHarness | undefined, context: Context): Promise<Evidence[]> {
	const found: Evidence[] = [];
	const read = new Set<string>([conversationKey(api.conversationId)]);
	let writer = await readBack((cursor) => api.entries({}, PAGE, cursor, context), found);
	while (writer !== undefined && !read.has(writer)) {
		read.add(writer);
		const conversation = await open?.durable.conversation(writer as unknown as ConversationId, context);
		if (conversation === undefined) break;
		const above: Evidence[] = [];
		writer = await readBack((cursor) => conversation.entries({}, PAGE, cursor, context), above);
		found.push(...above.filter(({ source }) => source === "user"));
	}
	return found;
}

type Page = Awaited<ReturnType<HookApi["entries"]>>;

/** Adds what the entries say to `found`; answers the conversation of the agent that wrote to this one, if one did. */
async function readBack(page: (cursor: Page["next"]) => Promise<Page>, found: Evidence[]): Promise<string | undefined> {
	let writer: string | undefined;
	let cursor: Page["next"];
	for (let n = 0; n < PAGES; n++) {
		const { items, next } = await page(cursor);
		for (const entry of items) {
			found.push(...evidenceOf(entry).reverse());
			const author = inputAuthor(entry);
			if (author?.kind === "conversation" && author.main === true) writer = author.conversation;
		}
		if (next === undefined) break;
		cursor = next;
	}
	return writer;
}
