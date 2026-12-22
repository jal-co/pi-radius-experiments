// Pull requests as GitHub has them, asked with the person's own `gh`.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";
import type { Pull } from "./contract.ts";
import { PULL, TOOLS } from "./linear.ts";

const run = promisify(execFile);
const FRESH = 60_000;
const known = new Map<string, { readonly at: number; readonly pull: Pull | undefined }>();

type Check = { readonly conclusion?: string; readonly status?: string; readonly state?: string };
export type Answer = {
	readonly title: string;
	readonly state: "OPEN" | "CLOSED" | "MERGED";
	readonly isDraft: boolean;
	readonly mergedAt: string | null;
	readonly mergeable: string;
	readonly reviewDecision: string;
	readonly statusCheckRollup: readonly Check[] | null;
};

const passed = ({ conclusion, state }: Check) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(conclusion || state || "");

export function pullOf(url: string, answer: Answer): Pull {
	const { title, state, isDraft, mergedAt, mergeable, reviewDecision, statusCheckRollup } = answer;
	const ready = reviewDecision === "APPROVED" && mergeable === "MERGEABLE" && (statusCheckRollup ?? []).every(passed);
	const stage = state === "MERGED" ? "merged" : state === "CLOSED" ? "closed" : isDraft ? "draft" : ready ? "merge" : "review";
	return { url, title, stage, ...(mergedAt ? { mergedAt: Date.parse(mergedAt) } : {}) };
}

async function read(url: string): Promise<Pull | undefined> {
	const before = known.get(url);
	// A merged one is final.
	if (before && (before.pull?.stage === "merged" || Date.now() - before.at < FRESH)) return before.pull;
	let pull = before?.pull;
	try {
		const { stdout } = await run(
			"gh",
			["pr", "view", url, "--json", "title,state,isDraft,mergedAt,mergeable,reviewDecision,statusCheckRollup"],
			{ timeout: 15_000, maxBuffer: 4_000_000, env: { HOME: homedir(), PATH: TOOLS, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } },
		);
		pull = pullOf(url, JSON.parse(stdout) as Answer);
	} catch {
		// Offline, signed out, or not ours to see: what was known stays.
	}
	known.set(url, { at: Date.now(), pull });
	return pull;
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
