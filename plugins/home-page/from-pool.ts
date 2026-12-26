// The Claude accounts' limits, for the home page: a component that draws what its child makes of them. Two plugins
// share no code, so the same file is in jalco.claude-pool (`for-home.ts`), which offers it, and in jalco.home-page
// (`from-pool.ts`), which draws it.
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** A limit of an account's plan. `share`: how much is used, 1 all of it. `resetsAt`: `undefined` where nobody said. */
export type PlanWindow = {
	readonly label: string;
	readonly share: number;
	readonly standing: "neutral" | "warning" | "reached";
	readonly resetsAt?: number | undefined;
};

/** An account, with the limits that stand now: none before its first answer, and none once they started over. */
export type PlanAccount = {
	readonly id: string;
	readonly problem?: "refused" | "unreadable" | undefined;
	readonly windows: readonly PlanWindow[];
};

/** `undefined`: they are being read. */
export const FromPool = plugin("jalco.claude-pool").component<{
	readonly children: (accounts: readonly PlanAccount[] | undefined) => ReactNode;
}>("limits");
