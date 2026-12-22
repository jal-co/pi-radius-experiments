// Command's row at the top of the coding app's sidebar, with how many requests wait on you.
import { ButtonLink } from "@earendil-works/elanor-react";
import { RequestInbox, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { InboxIcon, useAction, useHeld, useLinks } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import styles from "./app.module.css";
import { CommandApp } from "./contract.ts";
import { commandPlugin } from "./plugin.ts";

function CommandRow({ root }: { readonly root: WorkspaceId }) {
	const links = useLinks();
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [count, setCount] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision` is the reason to count again
	useEffect(() => {
		if (held === undefined) return;
		let live = true;
		void overlap((ctx) => held.plain.count({}, ctx)).then((result) => {
			if (live && result.kind === "done") setCount(result.value);
		});
		return () => {
			live = false;
		};
	}, [held, revision, overlap]);
	return (
		<ButtonLink
			className={styles.rail}
			hierarchy="tertiary"
			semantic="neutral"
			iconStart={<InboxIcon />}
			href={links.href({ kind: "workspace", workspace: root }, { kind: "app", app: CommandApp })}
		>
			<span className={styles.railRow}>
				Command
				{count > 0 && <span className={styles.count} role="img" aria-label={`${count} waiting on you`}>{count}</span>}
			</span>
		</ButtonLink>
	);
}

export const COMMAND_SECTION: CodingRailSection = {
	slot: "header",
	part: commandPlugin.id("rail"),
	order: 3,
	component: CommandRow,
};
