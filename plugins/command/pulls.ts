// Pull requests as GitHub has them, asked with the person's own `gh`.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import type { Pull } from "./contract.ts";
import { PULL, TOOLS } from "./linear.ts";

const run = promisify(execFile);
/** GitHub's CLI (`COMMAND_GH` for tests). */
const gh = () => process.env.COMMAND_GH ?? "gh";
const FRESH = 60_000;
const known = new Map<string, { readonly at: number; readonly pull: Pull | undefined }>();

type Check = { readonly conclusion?: string; readonly status?: string; readonly state?: string };
export type Answer = {
	readonly title: string;
	readonly state: "OPEN" | "CLOSED" | "MERGED";
	readonly isDraft: boolean;
	readonly mergedAt: string | null;
	readonly headRefOid?: string;
	readonly mergeable: string;
	readonly reviewDecision: string;
	readonly statusCheckRollup: readonly Check[] | null;
};

const passed = ({ conclusion, state }: Check) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(conclusion || state || "");

export function pullOf(url: string, answer: Answer): Pull {
	const { title, state, isDraft, mergedAt, headRefOid, mergeable, reviewDecision, statusCheckRollup } = answer;
	const ready = reviewDecision === "APPROVED" && mergeable === "MERGEABLE" && (statusCheckRollup ?? []).every(passed);
	const stage = state === "MERGED" ? "merged" : state === "CLOSED" ? "closed" : isDraft ? "draft" : ready ? "merge" : "review";
	return { url, title, stage, ...(mergedAt ? { mergedAt: Date.parse(mergedAt) } : {}), ...(headRefOid ? { head: headRefOid } : {}) };
}

async function read(url: string): Promise<Pull | undefined> {
	const before = known.get(url);
	// A merged one is final.
	if (before && (before.pull?.stage === "merged" || Date.now() - before.at < (Number(process.env.COMMAND_PULLS_FRESH_MS) || FRESH))) return before.pull;
	let pull = before?.pull;
	try {
		const { stdout } = await run(
			gh(),
			["pr", "view", url, "--json", "title,state,isDraft,mergedAt,headRefOid,mergeable,reviewDecision,statusCheckRollup"],
			{ timeout: 15_000, maxBuffer: 4_000_000, env: { HOME: homedir(), PATH: TOOLS, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
		);
		pull = pullOf(url, JSON.parse(stdout) as Answer);
	} catch {
		// Offline, signed out, or not ours to see: what was known stays.
	}
	known.set(url, { at: Date.now(), pull });
	return pull;
}

/** `owner/name` of a GitHub remote's address; none for another host. */
export function slugOf(url: string): string | undefined {
	return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1];
}

/** The newest pull request of `branch` in `slug`, any state; none when there is none or GitHub can't say. */
export async function pullOfBranch(slug: string, branch: string): Promise<string | undefined> {
	try {
		const { stdout } = await run(
			gh(),
			["pr", "list", "--repo", slug, "--head", branch, "--state", "all", "--json", "url", "--limit", "1"],
			{ timeout: 15_000, maxBuffer: 1_000_000, env: { HOME: homedir(), PATH: TOOLS, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
		);
		const url = (JSON.parse(stdout) as { url?: string }[])[0]?.url;
		return url !== undefined && PULL.test(url) ? url : undefined;
	} catch {
		return undefined;
	}
}

/** Those of `urls` GitHub answers for, six at a time. */
export async function readPulls(urls: readonly string[]): Promise<Pull[]> {
	const left = [...new Set(urls.filter((url) => PULL.test(url)))];
	const pulls: Pull[] = [];
	await Promise.all(
		Array.from({ length: 6 }, async () => {
			for (let url = left.shift(); url !== undefined; url = left.shift()) {
				const pull = await read(url);
				if (pull) pulls.push(pull);
			}
		}),
	);
	return pulls;
}
