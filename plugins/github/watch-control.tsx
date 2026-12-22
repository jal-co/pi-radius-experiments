// The pane's watch control: Watch / Stop watching for the pull request shown, whether it is watched, and the watch's
// notes (its reads failing and slowed down, or it stopped waking the agent for comments). Watch tells the conversation
// the pane shows; the agent gets the watch's messages there.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Watch, WatchAnswer } from "./contract.ts";
import { Button, ErrorLine, EyeIcon, EyeOffIcon, Spinner } from "./kit/kit.js";
import { messages } from "./messages.ts";

const NOTE = "text-xs text-pretty wrap-anywhere text-muted-foreground";

/** What the control calls: `PullRequest`'s watch and unwatch. */
export type WatchCalls = {
	readonly watch: (
		args: { readonly at: Location; readonly conversation: ConversationKey; readonly number: number },
		context: Context,
	) => Promise<WatchAnswer>;
	readonly unwatch: (
		args: { readonly watch: Watch["watch"] },
		context: Context,
	) => Promise<{ readonly stopped: number }>;
};

/** The control for pull request `number` at `location`, told to `conversation`; `watched` is its watch, if any. */
export function WatchControl({
	calls,
	watched,
	location,
	conversation,
	number,
}: {
	readonly calls: WatchCalls;
	readonly watched: Watch | undefined;
	readonly location: Location;
	readonly conversation: ConversationKey;
	readonly number: number;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [refused, setRefused] = useRefused();
	const start = async () => {
		setRefused(undefined);
		const result = await action.run((ctx) => calls.watch({ at: location, conversation, number }, ctx));
		if (result.kind === "done" && result.value.kind !== "watching") setRefused(result.value);
	};
	const stop = async () => {
		if (watched === undefined) return;
		setRefused(undefined);
		await action.run((ctx) => calls.unwatch({ watch: watched.watch }, ctx));
	};
	return (
		<div className="flex flex-col items-start gap-2" data-github-watch={watched === undefined ? "off" : "on"}>
			<Button
				data-github-watch-button=""
				disabled={action.pending}
				onClick={() => void (watched === undefined ? start() : stop())}
				size="sm"
				variant="outline"
			>
				{action.pending ? <Spinner data-icon="inline-start" /> : watched === undefined ? <EyeIcon data-icon="inline-start" /> : <EyeOffIcon data-icon="inline-start" />}
				{t(watched === undefined ? "watch" : "stopWatching")}
			</Button>
			{watched === undefined ? null : <p className={NOTE}>{t("watching")}</p>}
			{watched !== undefined && watched.failures >= 3 ? (
				<p className={NOTE} data-github-watch-slow="">
					{t("watchSlow", watched.failures)}
				</p>
			) : null}
			{watched?.muted === true ? (
				<p className={NOTE} data-github-watch-muted="">
					{t("watchMuted")}
				</p>
			) : null}
			{refused === undefined ? null : <Refused answer={refused} folder={location.folder} />}
			<ErrorLine text={action.error} />
		</div>
	);
}

/** A watch the server would not start: why, in the empty states' words. */
function Refused({
	answer,
	folder,
}: {
	readonly answer: Exclude<WatchAnswer, { kind: "watching" }>;
	readonly folder: string;
}) {
	const { t } = useMessages(messages);
	const words = (() => {
		switch (answer.kind) {
			case "notOpen":
				return t("watchNotOpen");
			case "ghMissing":
				return t("ghMissing");
			case "notSignedIn":
				return t("notSignedIn");
			case "notRepository":
				return t("notRepository", folder);
			case "noRemote":
				return t("noRemote");
			case "noPullRequest":
				return answer.branch === "" ? t("noPullRequestDetached") : t("noPullRequest", answer.branch);
			case "failed":
				return `${t("failed")} ${answer.detail}`;
		}
	})();
	return (
		<p className={NOTE} data-github-watch-refused={answer.kind} role="alert">
			{words}
		</p>
	);
}

/** The last refusal of Watch, cleared at the next click. */
function useRefused() {
	return useState<Exclude<WatchAnswer, { kind: "watching" }> | undefined>(undefined);
}
