// The person's Linear issues, read as rex-linear reads them: with the API key its config names, a 1Password reference
// (`~/.rex/linear.json`). The key stays in this process's memory, and no message it can appear in is passed on.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Issue } from "./contract.ts";

const run = promisify(execFile);
const REFERENCE = /^op:\/\/[^/\r\n]+\/[^/\r\n]+\/([^/\r\n]+\/)?[^/\r\n]+$/;

/** Where a person's own tools are, which an app's server has no `PATH` for. */
export const TOOLS = [join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":");

type Config = { readonly tokenRef?: string; readonly repositories?: Readonly<Record<string, string>> };

export async function readConfig(): Promise<Config> {
	try {
		return JSON.parse(await readFile(process.env.REX_LINEAR_CONFIG ?? join(homedir(), ".rex", "linear.json"), "utf8")) as Config;
	} catch (error) {
		if ((error as { code?: string }).code === "ENOENT") throw new Error("Linear isn't set up: ~/.rex/linear.json is missing.");
		throw new Error("~/.rex/linear.json can't be read.");
	}
}

let token: string | undefined;

/** The Linear key, from 1Password's `op` (`COMMAND_OP` for tests). */
export async function readToken(): Promise<string> {
	if (token !== undefined) return token;
	const { tokenRef } = await readConfig();
	if (tokenRef === undefined || !REFERENCE.test(tokenRef)) throw new Error("~/.rex/linear.json has no 1Password reference (tokenRef).");
	// A server without a desktop signs `op` in with this alone.
	const service = process.env.OP_SERVICE_ACCOUNT_TOKEN;
	try {
		const { stdout } = await run(process.env.COMMAND_OP ?? "op", ["read", "--no-newline", tokenRef], {
			timeout: 15_000,
			maxBuffer: 16_384,
			env: {
				HOME: homedir(),
				PATH: TOOLS,
				AI_AGENT: "pi",
				PI_CODING_AGENT: "true",
				OP_BIOMETRIC_UNLOCK_ENABLED: "false",
				...(service ? { OP_SERVICE_ACCOUNT_TOKEN: service } : {}),
			},
		});
		const read = stdout.trim();
		if (read === "" || /\s/.test(read)) throw new Error("malformed");
		token = read;
		return read;
	} catch {
		throw new Error("1Password didn't give the Linear key (op read failed).");
	}
}

const FIELDS =
	"identifier title url branchName priority description completedAt state { name type } team { key } project { name } attachments { nodes { url } }";

type Node = {
	readonly identifier: string;
	readonly title: string;
	readonly url: string;
	readonly branchName: string | null;
	readonly priority: number | null;
	readonly description: string | null;
	readonly completedAt: string | null;
	readonly state: { readonly name: string; readonly type: string };
	readonly team: { readonly key: string };
	readonly project: { readonly name: string } | null;
	readonly attachments: { readonly nodes: readonly { readonly url: string }[] };
};

async function ask<T>(query: string, variables: Readonly<Record<string, string>> = {}): Promise<T> {
	const key = await readToken();
	const answer = await fetch("https://api.linear.app/graphql", {
		method: "POST",
		headers: { "content-type": "application/json", authorization: key.startsWith("lin_api_") ? key : `Bearer ${key}` },
		body: JSON.stringify({ query, variables }),
		signal: AbortSignal.timeout(20_000),
	});
	const body = (await answer.json().catch(() => ({}))) as { data?: T; errors?: readonly { message?: string }[] };
	if (answer.status === 401) token = undefined;
	if (!answer.ok || body.errors?.length || body.data === undefined)
		throw new Error(`Linear answered ${answer.status}: ${(body.errors?.[0]?.message ?? "no data").slice(0, 200)}`);
	return body.data;
}

export const PULL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;

/** As the board keeps it, its texts within the board's own limits. */
export function issueOf(node: Node): Issue {
	const prs = node.attachments.nodes.map(({ url }) => url).filter((url) => PULL.test(url));
	return {
		id: node.identifier,
		title: node.title.slice(0, 500),
		url: node.url,
		state: node.state.name.slice(0, 80),
		stateType: node.state.type,
		priority: node.priority ?? 0,
		team: node.team.key,
		...(node.project ? { project: node.project.name.slice(0, 200) } : {}),
		...(node.branchName ? { branch: node.branchName.slice(0, 200) } : {}),
		...(node.description ? { description: node.description.slice(0, 4000) } : {}),
		...(node.completedAt ? { completedAt: Date.parse(node.completedAt) } : {}),
		...(prs.length > 0 ? { prs: prs.slice(0, 10) } : {}),
	};
}

/** The start of yesterday, by this machine's clock. */
export function yesterday(now = Date.now()): number {
	const day = new Date(now);
	return new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1).getTime();
}

export async function myIssues(): Promise<{ readonly open: Issue[]; readonly finished: Issue[] }> {
	const { viewer } = await ask<{ viewer: { open: { nodes: Node[] }; done: { nodes: Node[] } } }>(
		`query Command($since: DateTimeOrDuration!) { viewer {
			open: assignedIssues(first: 100, orderBy: updatedAt, filter: { state: { type: { in: ["triage", "backlog", "unstarted", "started"] } } }) { nodes { ${FIELDS} } }
			done: assignedIssues(first: 50, orderBy: updatedAt, filter: { completedAt: { gte: $since } }) { nodes { ${FIELDS} } }
		} }`,
		{ since: new Date(yesterday()).toISOString() },
	);
	return { open: viewer.open.nodes.map(issueOf), finished: viewer.done.nodes.map(issueOf) };
}

/** An issue's id in `text`: on its own, or in its link. */
export const referenceIn = (text: string): string | undefined =>
	/(?:^|[/\s])([A-Za-z][A-Za-z0-9]{0,9}-\d{1,7})(?=$|[/\s?#])/.exec(text.trim())?.[1]?.toUpperCase();

export async function findIssues(text: string): Promise<Issue[]> {
	const id = referenceIn(text);
	if (id === undefined) {
		const { searchIssues } = await ask<{ searchIssues: { nodes: Node[] } }>(
			`query CommandSearch($term: String!) { searchIssues(term: $term, first: 30) { nodes { ${FIELDS} } } }`,
			{ term: text.trim() },
		);
		return searchIssues.nodes.map(issueOf);
	}
	try {
		const { issue } = await ask<{ issue: Node | null }>(`query CommandIssue($id: String!) { issue(id: $id) { ${FIELDS} } }`, { id });
		return issue ? [issueOf(issue)] : [];
	} catch (error) {
		if (/not found/i.test(String(error))) return [];
		throw error;
	}
}
