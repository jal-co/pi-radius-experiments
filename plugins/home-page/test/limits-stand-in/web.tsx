// Made-up accounts where Claude (pool) would tell its own (`from-pool.ts`).
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, plugin } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";

type Account = {
	readonly id: string;
	readonly problem?: string;
	readonly windows: readonly { label: string; share: number; standing: string; resetsAt?: number }[];
};
type Props = { readonly children: (accounts: readonly Account[]) => ReactNode };

const FromPool = plugin("jalco.claude-pool").component<Props>("limits");
const HOUR = 3_600_000;

function Limits({ children }: Props) {
	const [now] = useState(Date.now);
	return children([
		{
			id: "personal",
			windows: [
				{ label: "5-hour limit", share: 0.02, standing: "neutral", resetsAt: now + 2 * HOUR },
				{ label: "Weekly limit", share: 0.19, standing: "neutral", resetsAt: now + 110 * HOUR },
			],
		},
		{ id: "studio", windows: [{ label: "5-hour limit", share: 0.86, standing: "warning", resetsAt: now + 1.5 * HOUR }] },
		{ id: "spare", windows: [{ label: "Weekly limit", share: 1, standing: "reached", resetsAt: now + 51 * HOUR }] },
		{ id: "new", windows: [] },
		{ id: "old", problem: "refused", windows: [] },
	]);
}

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(FromPool, Limits)]);
});
