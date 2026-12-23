// The board's small dialogs: a line or two of the person's own words, a yes before something is stopped or removed, and
// every key.
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorLine, Kbd, KbdGroup, Textarea } from "./kit/kit.js";
import { Busy } from "./launch.tsx";

export function Prompt({
	title,
	placeholder,
	verb,
	onSubmit,
	onClose,
}: {
	readonly title: string;
	readonly placeholder: string;
	readonly verb: string;
	readonly onSubmit: (text: string) => void;
	readonly onClose: () => void;
}) {
	const [text, setText] = useState("");
	const submit = () => {
		if (text.trim() === "") return;
		onClose();
		onSubmit(text.trim());
	};
	return (
		<Dialog open onOpenChange={(open: boolean) => open || onClose()}>
			<DialogContent aria-describedby={undefined} className="font-sans sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
				</DialogHeader>
				<Textarea
					autoFocus
					aria-label={title}
					placeholder={placeholder}
					value={text}
					onChange={(event) => setText(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
						event.preventDefault();
						submit();
					}}
				/>
				<DialogFooter>
					<Button variant="ghost" onClick={onClose}>Cancel</Button>
					<Button disabled={text.trim() === ""} onClick={submit}>{verb}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export type Question = {
	readonly title: string;
	readonly body: ReactNode;
	readonly verb: string;
	readonly danger?: true;
	/** Another way to say yes, on its key. */
	readonly also?: { readonly key: string; readonly label: string; readonly run: () => void };
	readonly run: () => void;
};

/** Enter says yes: the button has the focus, so a key held since before the dialog doesn't press it. */
export function Confirm({ question, onClose }: { readonly question: Question; readonly onClose: () => void }) {
	const { title, body, verb, danger, also, run } = question;
	const yes = (what: () => void) => () => {
		onClose();
		what();
	};
	return (
		<Dialog open onOpenChange={(open: boolean) => open || onClose()}>
			<DialogContent
				className="font-sans sm:max-w-md"
				onKeyDown={(event: KeyboardEvent) => {
					if (event.repeat) event.preventDefault();
					else if (also && event.key === also.key && !event.metaKey && !event.ctrlKey) yes(also.run)();
				}}
			>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription asChild><div className="flex flex-col gap-2">{body}</div></DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="ghost" onClick={onClose}>Cancel</Button>
					{also && <Button variant="outline" onClick={yes(also.run)}>{also.label}<Kbd className="pointer-coarse:hidden">{also.key}</Kbd></Button>}
					<Button autoFocus variant={danger ? "destructive" : "default"} onClick={yes(run)}>{verb}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

const KEYS: readonly (readonly [string, string])[] = [
	["j k", "Move"], ["enter", "Open, answer or launch"], ["s", "Message the session"], ["o", "Open the pull request, or the issue"],
	["l", "Open in Linear"], ["u", "Resume a failed task, or bring back one cleaned up"], ["z", "Stash: out of the list until you bring it back, which z does on a stashed one"],
	["d", "Stop a task's run"], ["D", "Clean up: stop it, remove its worktree, take it out of the list"], ["a", "Clean up every merged task"],
	["h", "Hide the row, or show it again"], ["H", "The hidden rows"], ["n", "New task from a line"], ["w", "Queue a fix, starting nothing"],
	["/", "Search Linear, or paste an issue's link"], ["c", "Tell the coordinator"], ["x", "Show more: the Inbox's history, the backlog, cleaned up tasks. In Machines: stop the process"], ["r", "Refresh"], ["1 2 3 4 5", "Tabs"],
];

export function Keys({ onClose }: { readonly onClose: () => void }) {
	return (
		<Dialog open onOpenChange={(open: boolean) => open || onClose()}>
			<DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto font-sans sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Keys</DialogTitle>
				</DialogHeader>
				<dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
					{KEYS.map(([key, label]) => (
						<div key={key} className="contents">
							<dt><KbdGroup>{key.split(" ").map((each) => <Kbd key={each}>{each}</Kbd>)}</KbdGroup></dt>
							<dd className="text-muted-foreground">{label}</dd>
						</div>
					))}
				</dl>
			</DialogContent>
		</Dialog>
	);
}

/** Runs `work` once as it mounts, its failure shown until dismissed. */
export function Doing({ label, work, onDone }: { readonly label: string; readonly work: () => Promise<string | undefined>; readonly onDone: (said: string | undefined) => void }) {
	const [error, setError] = useState<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, as it mounts
	useEffect(() => {
		let live = true;
		work().then(
			(said) => live && onDone(said),
			(reason) => live && setError(reason instanceof Error ? reason.message : String(reason)),
		);
		return () => {
			live = false;
		};
	}, []);
	return error === undefined ? (
		<p className="flex items-center gap-2 text-xs text-muted-foreground"><Busy />{label}</p>
	) : (
		<div className="flex items-center gap-2">
			<div className="flex-1"><ErrorLine text={error} /></div>
			<Button size="sm" variant="ghost" onClick={() => onDone(undefined)}>Dismiss</Button>
		</div>
	);
}
