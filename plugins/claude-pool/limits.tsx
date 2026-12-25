// What the home page draws of the pool (`for-home.ts`): each account's limits as they stand now. There is one pool, so
// any Claude (pool) provider the person sees tells it.
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useMessages, useThing, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { PoolModels } from "./contract.ts";
import type { PlanAccount } from "./for-home.ts";
import { messages } from "./messages.ts";
import { planOf } from "./plan.ts";

export function Limits({
	children,
}: {
	readonly children: (accounts: readonly PlanAccount[] | undefined) => ReactNode;
}) {
	const { t } = useMessages(messages);
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const things = useThings(PI_WORKSPACE, { kind: PoolModels });
	const row = things.kind === "ready" ? things.rows[0] : undefined;
	const hold = useThing(PoolModels, root ?? PI_WORKSPACE, root && row && idOf(PoolModels, row), ["accounts"]);
	if (hold.kind === "ready")
		return children(hold.held.data.accounts.map((account) => planOf(account, Date.now(), (name) => t("limit", name))));
	return children(things.kind === "loading" || (row && hold.kind === "loading") ? undefined : []);
}
