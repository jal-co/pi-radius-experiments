// The secrets a machine's shell gives the agents' commands, read so their values are hidden also where no name stands
// beside them. They stay in this process's memory: never stored, logged or sent.

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Hider, READ_SHELL } from "./detect.ts";

const AGAIN_AFTER_MS = 60_000;
const READ_SECONDS = 5;
/** How long a message or a result waits for a machine that doesn't answer; what it says later still counts. */
const WAIT_MS = 6_000;

export class KnownSecrets {
	readonly #hider: Hider;
	readonly #read = new Map<string, { readonly at: number; readonly done: Promise<void> }>();

	constructor(hider: Hider) {
		this.#hider = hider;
	}

	/** Reads what is new on the agents' machines, and never fails: a hook that throws lets a result through unchecked. */
	async refresh(open: OpenHarness, context: Context): Promise<void> {
		try {
			await this.#readAll(open, context);
		} catch {
			reportError("hide-secrets", new Error("the agents' machines could not be listed"));
		}
	}

	/** Reads the machines the session's agents work on, each at most once a minute. A machine that can't be read is left. */
	async #readAll(open: OpenHarness, context: Context): Promise<void> {
		const places = new Map(Object.values(open.locations.value).map((place) => [place.machine, place]));
		await Promise.all(
			[...places].map(([machine, place]) => {
				const last = this.#read.get(machine);
				if (last !== undefined && Date.now() - last.at < AGAIN_AFTER_MS) return last.done;
				const read = open
					.env(place, context)
					.then((env) => (env === undefined ? undefined : this.#learn(env, context)))
					.catch(() => reportError("hide-secrets", new Error("a machine's shell variables could not be read")));
				const done = Promise.race([read, new Promise<void>((resolve) => setTimeout(resolve, WAIT_MS).unref())]);
				this.#read.set(machine, { at: Date.now(), done });
				return done;
			}),
		);
	}

	async #learn(env: ExecutionEnv, context: Context): Promise<void> {
		let text = "";
		const options = {
			cwd: env.cwd,
			env: {},
			inheritEnv: true,
			timeout: READ_SECONDS,
			onOutput: (piece: string) => {
				text += piece;
			},
		};
		await env.exec(READ_SHELL, options, context);
		this.#hider.learnFrom(text);
	}
}
