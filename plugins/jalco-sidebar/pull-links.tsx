// A session's pull requests at its row's end: one by its number, several as how many, listed under a pointer or a
// press. While the page shows them it asks the server to read those that are due again.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { type Pull, type PullState, SessionPulls } from "./contract.ts";
import { PullIcon } from "./icons.tsx";
import { Button, Popover, PopoverContent, PopoverTrigger } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { dueAt } from "./pulls.ts";
import styles from "./session-row.module.css";

const READ = ["pulls"] as const;
const NONE: readonly Pull[] = [];
const MINUTE = 60_000;

function usePulls(session: SessionId): readonly Pull[] {
	const hold = useHeld(SessionPulls, { session }, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const pulls = held?.data.pulls.rows ?? NONE;
	const { overlap } = useAction(held);
	useEffect(() => {
		const next = Math.min(...pulls.map(dueAt));
		if (held === undefined || next === Number.POSITIVE_INFINITY) return;
		const look = () => {
			if (document.visibilityState === "visible" && next <= Date.now())
				void overlap((ctx) => held.plain.refresh({}, ctx));
		};
		look();
		const timer = setInterval(look, MINUTE);
		document.addEventListener("visibilitychange", look);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", look);
		};
	}, [held, overlap, pulls]);
	return pulls;
}

/** What the badge of several shows: anything open first, as that is what is left to do. */
const RANK: readonly PullState[] = ["open", "draft", "merged", "closed"];

export function PullLinks({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	/** Under a resting pointer it opens, and the way over to it doesn't close it. */
	const over = (next: boolean) => ({
		[next ? "onPointerEnter" : "onPointerLeave"]: (event: { readonly pointerType: string }) => {
			if (event.pointerType !== "mouse") return;
			clearTimeout(timer.current);
			timer.current = setTimeout(() => setOpen(next), next ? 100 : 200);
		},
	});
	const pulls = usePulls(session);
	const [first] = pulls;
	if (first === undefined) return null;
	if (pulls.length === 1) return <PullLink className={styles.pull} pull={first} short />;
	const state = RANK.find((each) => pulls.some((pull) => pull.state === each));
	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild {...over(true)} {...over(false)}>
				<button aria-label={t("pulls", pulls.length)} className={styles.pull} data-state-of={state} data-threads-pulls="" type="button">
					<PullIcon />+{pulls.length}
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				aria-label={t("pulls", pulls.length)}
				className="w-max max-w-[min(24rem,90vw)] gap-0 p-1 font-sans"
				onOpenAutoFocus={(event: Event) => event.preventDefault()}
				side="right"
				{...over(true)}
				{...over(false)}
			>
				{pulls.map((pull) => (
					<Button asChild className="w-full min-w-0 justify-start font-normal" key={pull.url} size="sm" variant="ghost">
						<PullLink className={styles.pullLine} pull={pull} />
					</Button>
				))}
			</PopoverContent>
		</Popover>
	);
}

function PullLink({
	pull: { url, number, title, state, repo },
	className,
	short = false,
	...slot
}: {
	readonly pull: Pull;
	readonly className: string | undefined;
	readonly short?: boolean;
} & Omit<ComponentProps<"a">, "className" | "href">) {
	const { t } = useMessages(messages);
	// Until GitHub was asked, its repository says which one it is.
	const named = title === "" ? repo : title;
	return (
		<a
			{...slot}
			aria-label={t("pull", number, t(state), named)}
			className={className}
			data-state-of={state}
			href={url}
			rel="noreferrer"
			target="_blank"
			title={short ? `${named} (${t(state)})` : undefined}
		>
			<PullIcon />
			{short ? (
				number
			) : (
				<>
					<span className={styles.number}>#{number}</span>
					<span className={styles.pullTitle}>{named}</span>
				</>
			)}
		</a>
	);
}
