// The accounts' tokens, read from 1Password with the `op` command on the server and kept in its memory only: never in a
// file, a log, an error or a page.
import { execFile } from "node:child_process";
import type { ReadProblem } from "./contract.ts";

const OP_TIMEOUT_MS = 10_000;

/** A token that couldn't be read, and why (never what `op` printed: it can name the vault). */
export class TokenUnreadable extends Error {
	readonly problem: ReadProblem;
	constructor(problem: ReadProblem) {
		super(`the token can't be read (${problem})`);
		this.problem = problem;
	}
}

/** Whether `token` could be one: something without spaces. */
export const usableToken = (token: string | undefined): token is string => !!token && !/\s/.test(token);

/** Reads `reference` with `op read`, in `env` (the login shell's PATH finds it), without a shell. */
export function readWithOp(reference: string, env: Record<string, string | undefined>): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(
			"op",
			["read", "--no-newline", reference],
			{
				encoding: "utf8",
				timeout: OP_TIMEOUT_MS,
				maxBuffer: 16_384,
				// No prompt and no window: a read that needs one fails instead of waiting for a person. `AI_AGENT` and
				// `PI_CODING_AGENT` say who reads, as pi does: a wrapper on the PATH may sign in as an agents' account then.
				env: { ...env, AI_AGENT: "pi", PI_CODING_AGENT: "true", OP_BIOMETRIC_UNLOCK_ENABLED: "false" },
			},
			(error, stdout) => {
				if (error === null) return resolve(stdout);
				const failure = error as NodeJS.ErrnoException & { killed?: boolean };
				if (failure.code === "ENOENT") return reject(new TokenUnreadable("noOp"));
				if (failure.killed === true || failure.code === "ETIMEDOUT") return reject(new TokenUnreadable("timeout"));
				reject(new TokenUnreadable("failed"));
			},
		);
	});
}

/**
 * The tokens by reference, each read once and kept for the server's life, so that requests don't wait for 1Password. A
 * failed or empty read isn't kept: the next request reads again. `forget` drops one Anthropic refused, so a token
 * changed in 1Password is read again without a restart.
 */
export function tokenReader(read: (reference: string) => Promise<string>) {
	const kept = new Map<string, Promise<string>>();
	return {
		read(reference: string): Promise<string> {
			const known = kept.get(reference);
			if (known !== undefined) return known;
			const pending = read(reference)
				.then((value) => {
					const token = value.trim();
					if (!usableToken(token)) throw new TokenUnreadable("empty");
					return token;
				})
				.catch((error: unknown) => {
					kept.delete(reference);
					throw error instanceof TokenUnreadable ? error : new TokenUnreadable("failed");
				});
			kept.set(reference, pending);
			return pending;
		},
		forget(reference: string): void {
			kept.delete(reference);
		},
		/** Drops every kept token but those of `references`. */
		keepOnly(references: readonly string[]): void {
			for (const reference of kept.keys()) if (!references.includes(reference)) kept.delete(reference);
		},
	};
}
export type TokenReader = ReturnType<typeof tokenReader>;
