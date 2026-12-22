// The accounts' editor, for the provider's Admins: each account's name and the 1Password reference of its token. A
// reference names an item, never the token, and only Admins see them.
import { type Access, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import type { AccountSource, PoolModels } from "./contract.ts";
import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	ErrorLine,
	Field,
	FieldError,
	FieldLabel,
	Input,
	PlusIcon,
	portalRoot,
	Trash2Icon,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

type Editing = NonNullable<Access<typeof PoolModels.contract, "editAccounts">>;

const NAME = /^[a-z0-9][a-z0-9_-]*$/;
const REFERENCE = /^op:\/\/[^/\r\n]+\/[^/\r\n]+\/([^/\r\n]+\/)?[^/\r\n]+$/;

type Draft = { readonly key: number; readonly id: string; readonly tokenRef: string };

export function AccountsEditor({
	sources,
	editing,
}: {
	readonly sources: readonly AccountSource[];
	readonly editing: Editing;
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const [drafts, setDrafts] = useState<readonly Draft[]>([]);
	const [shown, setShown] = useState(false);
	const action = useAction(editing);
	const begin = () => {
		const start = sources.length === 0 ? [{ id: "", tokenRef: "" }] : sources;
		setDrafts(start.map(({ id, tokenRef }, key) => ({ key, id, tokenRef })));
		setShown(false);
		setOpen(true);
	};
	const change = (key: number, patch: Partial<Omit<Draft, "key">>) =>
		setDrafts((now) => now.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
	const kept = drafts.filter(({ id, tokenRef }) => id.trim() !== "" || tokenRef.trim() !== "");
	const wrong = (draft: Draft) => ({
		id: !NAME.test(draft.id.trim()) || kept.filter(({ id }) => id.trim() === draft.id.trim()).length > 1,
		tokenRef: !REFERENCE.test(draft.tokenRef.trim()),
	});
	const valid = kept.every((draft) => !wrong(draft).id && !wrong(draft).tokenRef);
	const submit = async () => {
		setShown(true);
		if (!valid) return;
		const accounts = kept.map(({ id, tokenRef }) => ({ id: id.trim(), tokenRef: tokenRef.trim() }));
		const result = await action.run((ctx) => editing.setAccounts({ accounts }, ctx));
		if (result.kind === "done") setOpen(false);
	};
	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<Button data-pool-edit="" onClick={begin} size="sm" variant="outline">
				{t("edit")}
			</Button>
			<DialogContent className="max-h-[90dvh] overflow-y-auto font-sans sm:max-w-xl" container={portalRoot()}>
				<form
					className="flex flex-col gap-4"
					data-pool-editor=""
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t("editTitle")}</DialogTitle>
						<DialogDescription>{t("editNote")}</DialogDescription>
					</DialogHeader>
					<ul className="flex flex-col gap-4">
						{drafts.map((draft) => (
							<Row
								change={(patch) => change(draft.key, patch)}
								draft={draft}
								key={draft.key}
								remove={() => setDrafts((now) => now.filter(({ key }) => key !== draft.key))}
								wrong={shown && kept.includes(draft) ? wrong(draft) : { id: false, tokenRef: false }}
							/>
						))}
					</ul>
					<Button
						className="self-start"
						data-pool-add=""
						onClick={() =>
							setDrafts((now) => [
								...now,
								{ key: Math.max(-1, ...now.map(({ key }) => key)) + 1, id: "", tokenRef: "" },
							])
						}
						size="sm"
						type="button"
						variant="ghost"
					>
						<PlusIcon data-icon="inline-start" />
						{t("addAccount")}
					</Button>
					<ErrorLine text={action.error} />
					<DialogFooter>
						<Button onClick={() => setOpen(false)} type="button" variant="outline">
							{t("cancel")}
						</Button>
						<Button data-pool-save="" disabled={action.pending} type="submit">
							{t("save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function Row({
	draft,
	change,
	remove,
	wrong,
}: {
	readonly draft: Draft;
	readonly change: (patch: Partial<Omit<Draft, "key">>) => void;
	readonly remove: () => void;
	readonly wrong: { readonly id: boolean; readonly tokenRef: boolean };
}) {
	const { t } = useMessages(messages);
	const name = useId();
	const reference = useId();
	return (
		<li
			className="flex items-start gap-2 border-b pb-4 last:border-b-0 last:pb-0 sm:border-b-0 sm:pb-0"
			data-pool-draft=""
		>
			<div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
				<Field data-invalid={wrong.id || undefined}>
					<FieldLabel htmlFor={name}>{t("name")}</FieldLabel>
					<Input
						aria-invalid={wrong.id || undefined}
						autoCapitalize="none"
						autoComplete="off"
						className="font-mono"
						id={name}
						onChange={(event) => change({ id: event.currentTarget.value })}
						placeholder={t("namePlaceholder")}
						spellCheck={false}
						value={draft.id}
					/>
					{wrong.id ? <FieldError>{t("badName")}</FieldError> : null}
				</Field>
				<Field data-invalid={wrong.tokenRef || undefined}>
					<FieldLabel htmlFor={reference}>{t("reference")}</FieldLabel>
					<Input
						aria-invalid={wrong.tokenRef || undefined}
						autoCapitalize="none"
						autoComplete="off"
						className="font-mono"
						id={reference}
						onChange={(event) => change({ tokenRef: event.currentTarget.value })}
						placeholder={t("referencePlaceholder")}
						spellCheck={false}
						value={draft.tokenRef}
					/>
					{wrong.tokenRef ? <FieldError>{t("badReference")}</FieldError> : null}
				</Field>
			</div>
			<Button
				aria-label={t("remove", draft.id.trim())}
				className="mt-6 shrink-0"
				onClick={remove}
				size="icon"
				type="button"
				variant="ghost"
			>
				<Trash2Icon />
			</Button>
		</li>
	);
}
