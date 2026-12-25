// An account's limits as they stand at a time, for the home page (`for-home.ts`).
import { NO_TIME } from "@earendil-works/pi-roam/v1";
import type { AccountView } from "./contract.ts";
import type { PlanAccount, PlanWindow } from "./for-home.ts";
import { standing } from "./usage.ts";

export const planOf = (
	{ id, state, usage }: Pick<AccountView, "id" | "state" | "usage">,
	now: number,
	label: (name: string) => string,
): PlanAccount => ({
	id,
	problem: state === "refused" || state === "unreadable" ? state : undefined,
	windows: usage.windows.flatMap((window): PlanWindow[] => {
		const { kind, share } = standing(window, now);
		if (kind === "reset") return [];
		const { name, resetsAt } = window;
		return [{ label: label(name), share, standing: kind, resetsAt: resetsAt === NO_TIME ? undefined : resetsAt }];
	}),
});
