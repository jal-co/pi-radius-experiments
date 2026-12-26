import { type Access, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type InputHTMLAttributes, type ReactNode, useEffect, useId, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import type { MapKind } from "./contract.ts";
import type { FeedAction, ReviewedFeed } from "./feed.ts";
import {
	Button,
	Checkbox,
	ErrorLine,
	Field,
	FieldDescription,
	FieldLabel,
	Input,
	Skeleton,
	Textarea,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { Picker } from "./picker.tsx";
import { SidePanel } from "./side-panel.tsx";

const empty: ReviewedFeed = {
	name: "",
	version: "",
	url: "",
	path: "",
	code: "",
	folder: "",
	proposed: false,
	seconds: 60,
	enabled: false,
	hasToken: false,
	status: "idle",
	last: 0,
};

function TextField({
	label,
	hint,
	onChange,
	...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
	readonly label: string;
	readonly hint?: ReactNode;
	readonly onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input {...input} id={id} onChange={(event) => onChange(event.target.value)} />
			{hint ? <FieldDescription className="wrap-anywhere">{hint}</FieldDescription> : null}
		</Field>
	);
}

export function FeedPanel({ edit, onClose }: { edit: Access<typeof MapKind.contract, "edit">; onClose: () => void }) {
	const { t } = useMessages(messages);
	const id = useId();
	const { pending, error, run } = useAction(edit);
	const [items, setItems] = useState<ReviewedFeed[]>();
	const [saved, setSaved] = useState(empty);
	const [draft, setDraft] = useState(empty);
	const [token, setToken] = useState("");
	const [forget, setForget] = useState(false);
	const [preview, setPreview] = useState("");
	const [confirm, setConfirm] = useState<"remove" | "enable" | "test" | "close">();
	useEffect(() => {
		let ignore = false;
		void run((ctx) => edit.feeds({ action: "list" }, ctx)).then((result) => {
			if (ignore || result.kind !== "done" || !result.value) return;
			const rows = result.value.items;
			setItems(rows);
			setSaved(rows[0] ?? empty);
			setDraft(rows[0] ?? empty);
		});
		return () => {
			ignore = true;
		};
	}, [edit, run]);
	function select(row = empty) {
		setDraft(row);
		setSaved(row);
		setToken("");
		setForget(false);
		setPreview("");
	}
	const { version, name, url, path, code, seconds } = draft;
	const dirty = saved !== draft || !!token || forget;
	const invalid =
		!/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(name) ||
		!code.trim() ||
		!Number.isInteger(seconds) ||
		seconds < 10 ||
		seconds > 86400 ||
		(!url && !!token);
	async function act(action: FeedAction) {
		const result = await run((ctx) => edit.feeds(action, ctx));
		if (result.kind !== "done" || !result.value) return;
		const { items, preview } = result.value;
		setItems(items);
		select(items.find((row) => row.name === name) ?? items[0]);
		setPreview(preview ?? "");
	}
	function close() {
		if (!pending) {
			if (dirty) setConfirm("close");
			else onClose();
		}
	}
	const controls = version && !dirty;
	const review = t("sourceReview", url, path ? `${saved.folder}/${path}` : "", saved.tokenFrom ?? "");
	const confirmation = {
		close: { title: t("discard"), text: t("lose"), act: t("discardScript"), danger: true },
		test: {
			title: t("testScript"),
			text: t("testText") + review,
			act: t("test"),
		},
		enable: { title: t("enableScript"), text: t("approve", seconds) + review, act: t("enable") },
		remove: { title: t("removeScript"), text: t("removeText"), act: t("remove"), danger: true },
	};
	const state = [
		saved.enabled ? t("activeScript") : t("offScript"),
		saved.status !== "idle" || saved.enabled ? t(saved.status) : "",
		saved.last ? new Date(saved.last).toLocaleString() : "",
	];
	return (
		<SidePanel
			busy={pending}
			focusClose
			foot={
				controls ? (
					<>
						<Button className="me-auto" onClick={() => setConfirm("remove")} size="sm" variant="ghost">
							{t("remove")}
						</Button>
						<Button onClick={() => void act({ action: "list" })} size="sm" variant="ghost">
							{t("reload")}
						</Button>
						<Button
							data-feed-test=""
							onClick={() =>
								saved.proposed && (url || path)
									? setConfirm("test")
									: void act({ action: "test", name, version })
							}
							size="sm"
							variant="outline"
						>
							{t("test")}
						</Button>
						{saved.enabled ? (
							<Button onClick={() => void act({ action: "disable", name, version })} size="sm" variant="outline">
								{t("disable")}
							</Button>
						) : (
							<Button onClick={() => setConfirm("enable")} size="sm">
								{t("enable")}
							</Button>
						)}
					</>
				) : (
					<>
						{dirty ? (
							<Button onClick={() => select(saved)} size="sm" variant="ghost">
								{t("reset")}
							</Button>
						) : null}
						<Button
							data-feed-save=""
							disabled={invalid || !dirty}
							onClick={() =>
								void act({
									action: "save",
									name,
									version,
									url,
									path,
									code,
									seconds,
									...(forget ? { token: "" } : token ? { token } : {}),
								})
							}
							size="sm"
						>
							{t("saveDisabled")}
						</Button>
					</>
				)
			}
			onClose={close}
			onKeyDown={(event) => {
				if (event.key === "Escape" && !confirm && !event.defaultPrevented) {
					event.preventDefault();
					close();
				}
			}}
			title={t("scripts")}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-3 pt-1 pb-3" inert={pending}>
				{items ? (
					<>
						<Field>
							<FieldLabel>{t("script")}</FieldLabel>
							<Picker
								disabled={dirty}
								label={t("script")}
								onPick={(next) => select(items.find((row) => row.name === next))}
								options={[
									...items.map((row) => ({ value: row.name, label: row.name })),
									{ value: "", label: t("newScript") },
								]}
								value={saved.name}
							/>
							{version ? <FieldDescription>{state.filter(Boolean).join(", ")}</FieldDescription> : null}
						</Field>
						{version ? null : (
							<TextField
								data-feed-name=""
								hint={t("nameHint")}
								label={t("scriptName")}
								maxLength={48}
								onChange={(name) => setDraft({ ...draft, name })}
								value={name}
							/>
						)}
						{saved.proposed ? <p>{t("proposed")}</p> : null}
						<Field>
							<FieldLabel htmlFor={id}>{t("javascript")}</FieldLabel>
							<Textarea
								className="max-h-72 min-h-32 font-mono text-xs"
								data-feed-code=""
								id={id}
								maxLength={8192}
								onChange={(event) => setDraft({ ...draft, code: event.target.value })}
								spellCheck={false}
								value={code}
							/>
							<FieldDescription>{t("inputs")}</FieldDescription>
						</Field>
						<TextField
							inputMode="numeric"
							label={t("interval")}
							maxLength={5}
							onChange={(value) => {
								if (/^\d*$/.test(value)) setDraft({ ...draft, seconds: Number(value) });
							}}
							value={String(seconds || "")}
						/>
						<TextField
							hint={saved.hasToken && saved.url !== url ? t("newUrl") : undefined}
							label={t("url")}
							maxLength={2048}
							onChange={(url) => {
								setDraft({ ...draft, url });
								setToken("");
							}}
							type="url"
							value={url}
						/>
						<TextField
							autoComplete="new-password"
							disabled={!url || forget}
							hint={
								saved.tokenFrom && saved.url === url && !forget && !token
									? t("tokenFrom", saved.tokenFrom)
									: undefined
							}
							label={t("token")}
							maxLength={4096}
							onChange={setToken}
							type="password"
							value={token}
						/>
						{saved.hasToken && saved.url === url ? (
							<Field orientation="horizontal">
								<Checkbox
									checked={forget}
									id={`${id}-forget`}
									onCheckedChange={(next: boolean | "indeterminate") => {
										setForget(next === true);
										setToken("");
									}}
								/>
								<FieldLabel htmlFor={`${id}-forget`}>{saved.tokenFrom ? t("unlink") : t("forget")}</FieldLabel>
							</Field>
						) : null}
						<TextField
							hint={saved.folder && path === saved.path ? `${saved.folder}/${path}` : undefined}
							label={t("file")}
							maxLength={512}
							onChange={(path) => setDraft({ ...draft, path })}
							placeholder="metrics/queue.json"
							value={path}
						/>
						<p className="text-muted-foreground">{t("review")}</p>
					</>
				) : error ? null : (
					<Skeleton className="h-40 w-full shrink-0" />
				)}
			</div>
			<div className="flex max-h-32 shrink-0 flex-col gap-2 overflow-auto p-2 empty:hidden">
				{preview && !dirty ? (
					<output
						className="rounded-md bg-muted p-2 font-mono text-xs wrap-anywhere select-text"
						data-feed-preview=""
					>
						{preview}
					</output>
				) : null}
				{error ? <ErrorLine text={error} /> : null}
			</div>
			{confirm ? (
				<ConfirmDialog
					{...confirmation[confirm]}
					onClose={() => setConfirm(undefined)}
					onConfirm={async () => {
						if (confirm === "close") onClose();
						else await act({ action: confirm, name, version });
					}}
				/>
			) : null}
		</SidePanel>
	);
}
