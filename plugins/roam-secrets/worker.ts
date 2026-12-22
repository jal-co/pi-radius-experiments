// The roam-secrets plugin on a session's worker: the agents' tools (request, run, list, forget) behind code mode
// under the secret kind's namespace, the gate that parks a request call until the person answers or the timeout
// passes, and a prompt section that tells the model when to ask and how to use a secret.

import {
	arr,
	bool,
	contribute,
	defineFacet,
	EpochMs,
	int,
	nul,
	obj,
	opt,
	type RequestId,
	type SessionId,
	SessionRequestWrites,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import {
	chord,
	defineExtension,
	hook,
	RequestSettled,
	raiseAsAgents,
	section,
	ToolTask,
	WorkerRuntime,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, HarnessPlugins, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	DEFAULT_TIMEOUT_SECONDS,
	MAX_TIMEOUT_SECONDS,
	REQUEST_TOOL,
	SecretAsk,
	SecretKind,
	SecretLifetime,
	SecretName,
	SecretRow,
	SecretScope,
	SecretUse,
} from "./contract.ts";
import { roamSecretsPlugin } from "./plugin.ts";

/** What the model is told about secrets (English: prompts are never translated). */
const SECRETS_TEXT =
	"This person keeps secrets in 1Password: when one is there, read it with the `op` CLI inside the command that " +
	"needs it, never printing it. Only when `op` can't give it, use Roam Secrets. " +
	"When a task needs a value the person must not type into the conversation (a root password, an API key, a token), " +
	'ask them for it with the `roam__secrets__secret` tools (`api("roam__secrets__secret")`): ' +
	"`roam__secrets__secret__request({ name, reason, timeoutSeconds? })` opens a dialog for the person and waits " +
	"until they answer or the timeout passes (5 minutes by default). The value never reaches you: use " +
	"`roam__secrets__secret__run({ name, command })` to run a shell command with the secret in `$ROAM_SECRET` (and " +
	"`$ROAM_SECRET_<NAME>`); the command's output has the value redacted. " +
	"`roam__secrets__secret__list()` lists remembered secret names and scopes without values, and " +
	"`roam__secrets__secret__forget({ name, scope? })` removes one. Never ask the person to paste a secret in chat.";

const INSTRUCTIONS =
	"request waits for a person: the request's dialog opens in the conversation and parks this tool call until the " +
	"person enters the secret or the timeout passes. The person chooses the scope (this conversation " +
	"or Global) and the lifetime (once, 10 minutes, 1 day, 1 month, or forever). Use run to execute a command with " +
	"the secret in the environment variable ROAM_SECRET (and ROAM_SECRET_<NAME>); the output redacts the value. " +
	"Once-used secrets are removed after one use. list never returns values.";

/** A raised request kept in the call's task, so a wake finds the same question. */
type Asked = { readonly request: RequestId; readonly deadline: number };

/** The memo key of `Asked` in the calling task. */
const ASKED = roamSecretsPlugin.id("asked");

/** The timeout given by a request call, bounded, or the default. */
function timeoutSecondsOf(args: Record<string, unknown>): number {
	const value = args.timeoutSeconds;
	if (typeof value === "number" && Number.isFinite(value)) {
		const rounded = Math.round(value);
		if (rounded >= 5 && rounded <= MAX_TIMEOUT_SECONDS) return rounded;
	}
	return DEFAULT_TIMEOUT_SECONDS;
}

/** Why a request did not give a secret, in words the model reads. */
function refusalText(status: "closed" | "declined" | "expired" | "resolved" | string): string {
	switch (status) {
		case "declined":
			return "roam-secrets: the person declined to provide the secret.";
		case "expired":
			return "roam-secrets: the secret request expired before it was answered.";
		case "closed":
			return "roam-secrets: the secret request was closed before it was answered.";
		default:
			return `roam-secrets: the secret request ended without an answer (${status}).`;
	}
}

/** The gate on the request tool: raises the request, parks the call and wakes on settlement or timeout. */
function askGate(session: SessionId) {
	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			if (call.name !== REQUEST_TOOL) return undefined;
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked !== undefined) {
				const settled = await api.readSignal(RequestSettled, asked.request, context);
				if (settled?.kind === "value") {
					if (settled.value.status === "resolved") return undefined;
					return { block: refusalText(settled.value.status) };
				}
			}
			const now = api.now();
			if (asked !== undefined && now >= asked.deadline) {
				// The wait is over: close the request so the person is not asked about a call that already failed.
				let status: string | undefined;
				try {
					const receipt = await chord(
						async (ctx) =>
							(await ctx.get(SessionRequestWrites, { session })).withdraw({ request: asked.request }, ctx),
						context,
					);
					status = receipt.status;
				} catch {
					// Gone or already settled: the settlement (if any) was read above.
				}
				if (status === "resolved") return undefined;
				const seconds = timeoutSecondsOf(call.arguments);
				return {
					block: `roam-secrets: timed out after ${seconds} seconds waiting for the person to enter the secret; the request was closed.`,
				};
			}
			const timeoutSeconds = timeoutSecondsOf(call.arguments);
			const deadline = asked?.deadline ?? now + timeoutSeconds * 1000;
			const input = {
				name: String(call.arguments.name ?? ""),
				reason: String(call.arguments.reason ?? ""),
				timeoutSeconds,
			};
			const gated = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
			let receipt: Awaited<ReturnType<typeof raiseAsAgents>>;
			try {
				receipt = await raiseAsAgents(
					SecretAsk,
					{ input, why: input.reason },
					withRequestInvocation(gated, context),
				);
			} catch (error) {
				if (asked !== undefined) {
					return { sleep: { until: deadline, signals: [RequestSettled.key(asked.request)] } };
				}
				throw error;
			}
			const request = asked?.request ?? receipt.request;
			if (asked === undefined) await api.memo<Asked>(ASKED, { request, deadline }, context);
			if (receipt.status !== "open" && receipt.status !== "resolved") {
				return { block: refusalText(receipt.status) };
			}
			return { sleep: { until: deadline, signals: [RequestSettled.key(request)] } };
		},
	});
}

function requestTool() {
	return defineTool({
		name: "request",
		description:
			"Asks the person for a secret (a password, API key or token) in a dialog, without the value appearing in " +
			"the conversation. Blocks this call until the person enters it or `timeoutSeconds` (default 5 minutes) " +
			"passes. The person chooses whether it is remembered for this conversation, project, or globally, and for " +
			"how long. Never returns the value: call `roam__secrets__secret__run` to use it. Answers " +
			"`{ name, scope, lifetime, expiresAt }`.",
		parameters: obj({
			name: SecretName,
			reason: str({ min: 1, max: 1000 }),
			timeoutSeconds: opt(int({ min: 5, max: MAX_TIMEOUT_SECONDS })),
		}),
		structuredOutputSchema: obj({
			name: SecretName,
			scope: SecretScope,
			lifetime: SecretLifetime,
			expiresAt: union([EpochMs, nul()]),
		}),
		execute: async (args, api, context) => {
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked === undefined) throw new Error("roam-secrets: the request was not raised");
			const settled = await api.readSignal(RequestSettled, asked.request, context);
			if (settled?.kind !== "value" || settled.value.status !== "resolved") {
				throw new Error("roam-secrets: the request was not resolved");
			}
			const result = settled.value.result;
			if (
				typeof result !== "object" ||
				result === null ||
				!("scope" in result) ||
				!("lifetime" in result) ||
				!("expiresAt" in result)
			) {
				throw new Error("roam-secrets: the request's answer is missing");
			}
			const scope = result.scope;
			const lifetime = result.lifetime;
			const expiresAt = result.expiresAt;
			if (typeof scope !== "string" || typeof lifetime !== "string") {
				throw new Error("roam-secrets: the request's answer is missing");
			}
			if (typeof expiresAt !== "number" && expiresAt !== null) {
				throw new Error("roam-secrets: the request's answer is missing");
			}
			return answered({
				name: args.name,
				scope: scope as "conversation" | "project" | "global",
				lifetime: lifetime as "once" | "10m" | "1d" | "1mo" | "forever",
				expiresAt: expiresAt as EpochMs | null,
			});
		},
	});
}

function listTool(session: SessionId) {
	return defineTool({
		name: "list",
		description:
			"Lists the secrets remembered for this conversation, this project and globally, without their values. " +
			"Answers `{ secrets: [{ name, scope, lifetime, expiresAt }] }`.",
		parameters: obj({}),
		structuredOutputSchema: obj({ secrets: arr(SecretRow) }),
		replay: "safe",
		execute: async (_args, _api, context) =>
			answered({
				secrets: await chord(async (ctx) => (await ctx.get(SecretUse, { session })).list({}, ctx), context),
			}),
	});
}

function forgetTool(session: SessionId) {
	return defineTool({
		name: "forget",
		description:
			"Removes the secret `name` remembered here (optionally only in `scope`: conversation, project or " +
			"global). Answers `{ removed }`.",
		parameters: obj({ name: SecretName, scope: opt(SecretScope) }),
		structuredOutputSchema: obj({ removed: int() }),
		execute: async ({ name, scope }, _api, context) =>
			answered({
				removed: await chord(
					async (ctx) => (await ctx.get(SecretUse, { session })).forget({ name, scope }, ctx),
					context,
				),
			}),
	});
}

/** The most output characters the run tool keeps (the tail). */
const MAX_OUTPUT_CHARS = 20_000;

/** Replaces `secret` in streamed output with a placeholder, keeping a suffix so a value split across chunks is caught. */
function redactorFor(secret: string) {
	const placeholder = "••••••";
	let pending = "";
	const emit = (text: string, last: boolean): string => {
		const data = pending + text;
		pending = "";
		let out = "";
		let at = 0;
		for (;;) {
			const found = data.indexOf(secret, at);
			if (found === -1) break;
			out += data.slice(at, found) + placeholder;
			at = found + secret.length;
		}
		const rest = data.slice(at);
		if (last) return out + rest;
		// Keep the longest suffix of `rest` that could start a secret split across the next chunk.
		let keep = 0;
		for (let size = Math.min(secret.length - 1, rest.length); size > 0; size--) {
			if (secret.startsWith(rest.slice(rest.length - size))) {
				keep = size;
				break;
			}
		}
		if (keep === 0) return out + rest;
		pending = rest.slice(rest.length - keep);
		return out + rest.slice(0, rest.length - keep);
	};
	return { push: (text: string) => emit(text, false), flush: () => emit("", true) };
}

function runTool(session: SessionId) {
	return defineTool({
		name: "run",
		description:
			"Runs a shell command in the current working directory with secret `name` in the environment variable " +
			"`ROAM_SECRET` (and `ROAM_SECRET_<NAME>`, upper-cased with non-alphanumerics as underscores). The " +
			"secret's value is redacted from the returned output. A once-used secret is consumed by this call. " +
			"Answers `{ output, exitCode, truncated }`.",
		parameters: obj({
			name: SecretName,
			command: str({ min: 1, max: 20_000 }),
			timeoutSeconds: opt(int({ min: 1, max: 3600 })),
		}),
		structuredOutputSchema: obj({ output: str(), exitCode: int(), truncated: bool() }),
		execute: async ({ name, command, timeoutSeconds }, api, context) => {
			const used = await chord(async (ctx) => (await ctx.get(SecretUse, { session })).use({ name }, ctx), context);
			const env = api.env;
			if (env === undefined) throw new Error("roam-secrets: no execution environment is configured");
			const secret = used.value;
			const varName = `ROAM_SECRET_${name.replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}`;
			const redact = redactorFor(secret);
			let output = "";
			let truncated = false;
			const append = (text: string) => {
				if (text === "") return;
				output += text;
				if (output.length > MAX_OUTPUT_CHARS) {
					output = output.slice(-MAX_OUTPUT_CHARS);
					truncated = true;
				}
			};
			let result: Awaited<ReturnType<typeof env.exec>>;
			try {
				result = await env.exec(
					command,
					{
						cwd: env.cwd,
						env: { ROAM_SECRET: secret, [varName]: secret },
						inheritEnv: true,
						timeout: timeoutSeconds ?? 120,
						onOutput: (text: string) => {
							append(redact.push(text));
						},
					},
					context,
				);
			} finally {
				append(redact.flush());
			}
			if (!result.ok) {
				if (result.error.code === "aborted" && context.abortSignal?.aborted) throw result.error;
				if (result.error.code === "timeout") {
					throw new Error(`Command timed out after ${timeoutSeconds ?? 120} seconds`);
				}
				throw new Error(String(result.error.message ?? result.error.code ?? result.error));
			}
			return answered({ output, exitCode: result.value.exitCode, truncated });
		},
	});
}

export default defineFacet((host) => {
	// A registry is read from a host-lifetime object's `self`, not the facet's setup.
	contribute(host, roamSecretsPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		thingTools(self, SecretKind, {
			description:
				"Secrets: ask a person for a secret without it entering the conversation, then use it in a command with " +
				"redacted output, list remembered names, or forget one.",
			instructions: INSTRUCTIONS,
			tools: () => [requestTool(), listTool(session), runTool(session), forgetTool(session)],
			hooks: [askGate(session)],
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: roamSecretsPlugin.id("agent"),
				sections: [section("roam-secrets", () => SECRETS_TEXT)],
			}),
		]);
	});
});
