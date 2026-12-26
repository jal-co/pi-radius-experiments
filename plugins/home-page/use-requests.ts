// The requests the person can answer now, read again each time their inbox says it changed.
import { RequestInbox, type RequestInboxPage, type Static } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";

type Rows = Static<typeof RequestInboxPage>["rows"];
const SHOWN = 50;

export function useRequests(): { readonly rows: Rows | undefined; readonly error: string | undefined } {
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [rows, setRows] = useState<Rows>();
	const [error, setError] = useState<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision is what asks for a new read
	useEffect(() => {
		if (held === undefined) return;
		let current = true;
		void overlap((ctx) => held.plain.actionablePage({ limit: SHOWN }, ctx)).then((read) => {
			if (!current) return;
			setError(read.kind === "failed" ? read.error : undefined);
			if (read.kind === "done") setRows(read.value.rows);
		});
		return () => {
			current = false;
		};
	}, [held, revision, overlap]);
	return { rows, error: error ?? (hold.kind === "failed" ? hold.error : undefined) };
}
