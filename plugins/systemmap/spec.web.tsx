import type { InputOf } from "@earendil-works/pi-roam/v1";
import { type Access, type MakeProps, useAction, useMakeState, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useMemo, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import type { MapKind, Snapshot } from "./contract.ts";
import { Button, ErrorLine, Field, FieldDescription, FieldLabel, Textarea } from "./kit/kit.js";
import { PHOTO_MAP_SPEC, SYSTEM_MAP_EXAMPLES } from "./map-examples.ts";
import { parseMap } from "./map-interaction.ts";
import type { SystemMapSpec } from "./map-schema.ts";
import { messages } from "./messages.ts";
import { Picker } from "./picker.tsx";
import { SidePanel } from "./side-panel.tsx";

function format(spec: SystemMapSpec) {
	return JSON.stringify(spec, null, 2);
}

function validate(text: string) {
	try {
		return { spec: parseMap(text) };
	} catch (error) {
		return { error: String(error instanceof Error ? error.message : error).slice(0, 512) };
	}
}

/** The host owns the name, Make button, and missing-input line. */
export function MapMake({ blocked, prefill, onState }: MakeProps<InputOf<typeof MapKind>>) {
	const { t } = useMessages(messages);
	const id = useId();
	const [choice, setChoice] = useState(prefill?.spec ? "custom" : "0");
	const [source, setSource] = useState(() => format(prefill?.spec ?? PHOTO_MAP_SPEC));
	const [edited, setEdited] = useState(Boolean(prefill?.spec));
	useMakeState(onState, () => {
		const parsed = choice === "custom" ? validate(source) : { spec: SYSTEM_MAP_EXAMPLES[Number(choice)]! };
		if (parsed.error !== undefined) return { kind: "missing", line: t("invalid", parsed.error) };
		return { kind: "ready", name: parsed.spec.title ?? "", input: { spec: parsed.spec } };
	}, [choice, source, t]);
	function pick(next: string) {
		if (next === "custom" && !edited && choice !== "custom") {
			const selected = SYSTEM_MAP_EXAMPLES[Number(choice)];
			if (selected) setSource(format(selected));
		}
		setChoice(next);
	}
	return (
		<div data-ui="systemmap" style={{ display: "contents" }}>
			<div className="flex flex-col gap-4 text-sm" inert={blocked}>
				<Field>
					<FieldLabel>{t("start")}</FieldLabel>
					<Picker
						label={t("start")}
						onPick={pick}
						options={[
							...SYSTEM_MAP_EXAMPLES.map((spec, i) => ({
								value: String(i),
								label: spec.title ?? t("kindTitle"),
							})),
							{ value: "custom", label: t("custom") },
						]}
						value={choice}
					/>
					{choice === "custom" ? null : <FieldDescription>{t("sample")}</FieldDescription>}
				</Field>
				{choice === "custom" ? (
					<Field>
						<FieldLabel htmlFor={id}>{t("json")}</FieldLabel>
						<Textarea
							className="max-h-80 font-mono text-xs"
							id={id}
							onChange={(event) => {
								setEdited(true);
								setSource(event.target.value);
							}}
							rows={10}
							spellCheck={false}
							value={source}
						/>
					</Field>
				) : null}
			</div>
		</div>
	);
}

type Draft = { revision: number; text: string };

/** Only Save writes. A draft belongs to its starting revision and survives hiding the panel or a concurrent write. */
export function SpecPanel({
	snapshot,
	edit,
	open,
	onClose,
}: {
	snapshot: Snapshot;
	edit: Access<typeof MapKind.contract, "edit"> | undefined;
	open: boolean;
	onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState<Draft>();
	const [confirm, setConfirm] = useState(false);
	const [failure, setFailure] = useState<string>();
	const action = useAction(edit);
	const saved = useMemo(() => format(snapshot.spec), [snapshot.spec]);
	const parsed = useMemo(() => draft && validate(draft.text), [draft]);
	if (!open) return null;
	const conflict = draft !== undefined && draft.revision !== snapshot.revision;
	const problem = conflict
		? t("conflict", snapshot.revision)
		: parsed?.error !== undefined
			? t("invalid", parsed.error)
			: failure;
	function change(text: string) {
		if (!edit || action.pending) return;
		setFailure(undefined);
		setDraft(text === saved ? undefined : { text, revision: draft?.revision ?? snapshot.revision });
	}
	async function save() {
		const spec = parsed?.spec;
		if (!edit || !draft || !spec || conflict || action.pending) return;
		const result = await action.run((ctx) => edit.write({ revision: draft.revision, spec }, ctx));
		if (result.kind === "done") {
			setDraft((current) => (current === draft ? undefined : current));
			setFailure(undefined);
		} else if (result.kind === "failed") setFailure(result.error);
	}
	return (
		<SidePanel
			foot={
				<>
					<span className="me-auto truncate ps-1 text-muted-foreground">
						{!edit ? t("readOnly") : draft ? t("draft") : t("sentRevision", snapshot.revision)}
					</span>
					{draft ? (
						<Button disabled={action.pending} onClick={() => setConfirm(true)} size="sm" variant="ghost">
							{t("reload")}
						</Button>
					) : null}
					{edit ? (
						<Button
							data-systemmap-save=""
							disabled={!parsed?.spec || conflict || action.pending}
							onClick={save}
							size="sm"
						>
							{t("save")}
						</Button>
					) : null}
				</>
			}
			onClose={onClose}
			title={t("json")}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-2 px-2 pb-2">
				<Textarea
					aria-invalid={parsed?.error !== undefined}
					aria-label={t("json")}
					autoFocus
					className="field-sizing-fixed min-h-16 flex-1 resize-none font-mono text-xs"
					onChange={(event) => change(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Escape" && !event.nativeEvent.isComposing && !event.defaultPrevented) {
							event.preventDefault();
							onClose();
						} else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
							event.preventDefault();
							void save();
						}
					}}
					readOnly={!edit || action.pending}
					spellCheck={false}
					value={draft?.text ?? saved}
				/>
				<div className="max-h-24 shrink-0 overflow-auto wrap-anywhere select-text empty:hidden">
					<ErrorLine text={problem} />
				</div>
			</div>
			{confirm ? (
				<ConfirmDialog
					act={t("discardAct")}
					danger
					onClose={() => setConfirm(false)}
					onConfirm={() => {
						setFailure(undefined);
						setDraft(undefined);
					}}
					text={t("discardText")}
					title={t("discard")}
				/>
			) : null}
		</SidePanel>
	);
}
