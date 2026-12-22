// Hides secrets on a session's worker: in tool results and their live output before they are stored, in what a model is
// sent, in what it writes, and (`inputs.ts`) in what comes in.

import { type Context, contribute, defineFacet, reportError } from "@earendil-works/pi-roam/v1";
import {
	defineExtension,
	GenerationTask,
	hook,
	type Message,
	section,
	type ToolExecutionApi,
	type ToolExecutionResult,
	type ToolRegistration,
	ToolTask,
	type Wrap,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Hider, HidingStream, hasMarker, type Mode } from "./detect.ts";
import { wrapInputs } from "./inputs.ts";
import { KnownSecrets } from "./known.ts";
import { hideSecretsPlugin } from "./plugin.ts";

const RULES =
	"Secrets are hidden before you see them: `[hidden: <name>]` stands for a value that exists and works. Use it without " +
	"its value: from the environment (`$<name>`), with `op`, or with Roam Secrets. Never put a marker in a file or a " +
	"command: those calls are refused. To change a file that holds one, edit the text around it.";

const NOT_WRAPPED =
	" WARNING: this version of Pi Roam doesn't let the Hide secrets plugin hide incoming messages before they are stored. " +
	"Tell the person once: a secret in a message or a mentioned file is kept in this chat's file until the plugin is updated.";

/** Tools that write to a file or run what they are given: a marker there would take the real value's place. */
const WRITES = new Set([
	"write",
	"edit",
	"bash",
	"powershell",
	"roam__secrets__secret__run",
	"pi__terminals__tools__open",
	"pi__terminals__tools__send",
]);

const REFUSED =
	"it holds a [hidden: <name>] marker, which would replace the real value. Leave that part of the file out of the " +
	"edit, or read the value from its environment variable.";

export default defineFacet((host) => {
	contribute(host, hideSecretsPlugin.id("agent"), (self) => {
		const harness = self.registry(SessionHarness);
		const hider = new Hider();
		const known = new KnownSecrets(hider);
		const refresh = async (context: Context) => {
			if (harness.value !== undefined) await known.refresh(harness.value, context);
		};
		let wrapFailed = false;
		self.on(harness, ({ value: open }) => {
			if (open === undefined) return;
			try {
				wrapInputs(open, hider, refresh);
				wrapFailed = false;
			} catch (error) {
				wrapFailed = true;
				reportError("hide-secrets: incoming messages are stored as they come", error);
			}
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: hideSecretsPlugin.id("agent"),
				sections: [section("hidden-secrets", () => RULES + (wrapFailed ? NOT_WRAPPED : ""))],
				wraps: ["bash", "powershell"].map((tool) => hidingOutput(tool, hider, refresh)),
				hooks: [
					hook(ToolTask, {
						beforeTool: (call) =>
							WRITES.has(call.name) && hasMarker(call.arguments) ? { block: REFUSED } : undefined,
						afterTool: async (_call, result, _api, context) => {
							await refresh(context);
							return hiddenResult(hider, result);
						},
					}),
					hook(GenerationTask, {
						beforeRequest: requestHook(hider),
						// Durable stores this very object right after: what the model wrote is hidden in place.
						afterResponse: (message) => {
							for (const part of message.content) hideWritten(hider, part);
						},
					}),
				],
			}),
		]);
	});
});

/** The result to store; one that can't be checked is withheld, as a hook that throws lets the result through. */
export function hiddenResult(hider: Hider, result: ToolExecutionResult): ToolExecutionResult {
	try {
		return hider.json(result, "all");
	} catch {
		reportError("hide-secrets", new Error("a tool's result could not be checked for secrets"));
		return {
			isError: true,
			output: [{ type: "text", text: "Withheld: this result could not be checked for secrets." }],
		};
	}
}

/** Hides `tool`'s output as it comes, so its live view and what is kept of it never hold a secret. */
function hidingOutput(tool: string, hider: Hider, refresh: (context: Context) => Promise<void>): Wrap {
	return {
		kind: "tool",
		tool,
		wrap: (base: ToolRegistration): ToolRegistration => ({
			...base,
			execute: async (args, api, context) => {
				await refresh(context);
				const stream = new HidingStream(hider);
				const decoder = new TextDecoder();
				const flush = () => {
					const rest = stream.end();
					if (rest !== "") api.output(rest);
				};
				const hiding: ToolExecutionApi = {
					...api,
					output: (chunk) => {
						const text = stream.push(typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true }));
						if (text !== "") api.output(text);
					},
					// Without a window the machine sends all of its output: a gap could cut a secret off its name.
					outputWindow: undefined,
					retainedOutput: () => {
						flush();
						return api.retainedOutput();
					},
				};
				try {
					return await base.execute(args, hiding, context);
				} finally {
					flush();
				}
			},
		}),
	};
}

type Part = Extract<Message, { role: "assistant" }>["content"][number];

/** Hides known secrets in what a model wrote. Signed thinking stays: a provider refuses it changed. */
function hideWritten(hider: Hider, part: Part): void {
	if (part.type === "text") part.text = hider.text(part.text, "certain");
	else if (part.type === "toolCall") part.arguments = hider.json(part.arguments, "certain");
	else if (part.type === "thinking" && !part.thinkingSignature) part.thinking = hider.text(part.thinking, "certain");
}

/** Hides what a request would still carry: chats from before the plugin, and values known only since. */
function requestHook(hider: Hider) {
	const seen = new WeakMap<Message, { readonly version: number; readonly message: Message }>();
	const hiddenMessage = (message: Message): Message => {
		const last = seen.get(message);
		if (last?.version === hider.version) return last.message;
		const mode: Mode = message.role === "assistant" ? "certain" : "all";
		let next = message;
		if (message.role !== "assistant") next = hider.json(message, mode);
		else {
			const content = message.content.map((part) => {
				const copy = { ...part };
				hideWritten(hider, copy);
				return copy;
			});
			if (JSON.stringify(content) !== JSON.stringify(message.content)) next = { ...message, content };
		}
		seen.set(message, { version: hider.version, message: next });
		return next;
	};
	return ({ messages }: { readonly messages: readonly Message[] }) => {
		// A value met in a later message is hidden in the earlier ones too, so the pass that learns nothing decides.
		let version: number;
		let next: Message[];
		do {
			version = hider.version;
			next = messages.map(hiddenMessage);
		} while (hider.version !== version);
		return { messages: next };
	};
}
