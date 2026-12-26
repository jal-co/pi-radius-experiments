// What Command knows of the sessions, for the home page: a component that draws what its child makes of it. Two plugins
// share no code, so the same file is in jalco.command (`for-home.ts`), which offers it, and in jalco.home-page
// (`from-command.ts`), which draws it.
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** A task: the name of its repository, and what it reported or its pull request's stage says. */
export type CommandTask = {
	readonly session: string;
	readonly project?: string | undefined;
	readonly says?: "merge" | "merged" | "stuck" | "ready" | undefined;
	readonly note?: string | undefined;
};

export type CommandSays = {
	readonly tasks: readonly CommandTask[];
	/** The coordinator's session: its answers don't wait for the person. */
	readonly coordinator?: string | undefined;
	/** The requests answered in words already, whose cards close later. */
	readonly answered: readonly string[];
	/** The sessions and requests the person put out of sight on the board. */
	readonly hidden: readonly string[];
};

/** `undefined`: the board is being read. */
export const FromCommand = plugin("jalco.command").component<{
	readonly children: (says: CommandSays | undefined) => ReactNode;
}>("says");
