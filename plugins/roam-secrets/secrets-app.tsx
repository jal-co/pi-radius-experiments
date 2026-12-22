// The saved-secrets page: the owner's list of secrets the agents remember, by scope, place and lifetime. Only
// metadata is read from the server; values stay encrypted in Pi's vault and are never sent here. The owner can
// remove a remembered secret.

import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import {
	homePath,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useState } from "react";
import { type SavedSecret, type SecretLifetime, type SecretScope, SecretsBoard } from "./contract.ts";
import {
	ArrowLeftIcon,
	Badge,
	Button,
	cn,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	ErrorLine,
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemTitle,
	KeyRoundIcon,
	RefreshCwIcon,
	Spinner,
} from "./kit/kit.js";
import { messages } from "./messages.ts";

const NO_READ = [] as const;
const SCOPE_LABEL: Readonly<Record<SecretScope, "scopeConversation" | "scopeProject" | "scopeGlobal">> = {
	conversation: "scopeConversation",
	project: "scopeProject",
	global: "scopeGlobal",
};
const LIFETIME_LABEL: Readonly<
	Record<SecretLifetime, "lifetimeOnce" | "lifetime10m" | "lifetime1d" | "lifetime1mo" | "lifetimeForever">
> = {
	once: "lifetimeOnce",
	"10m": "lifetime10m",
	"1d": "lifetime1d",
	"1mo": "lifetime1mo",
	forever: "lifetimeForever",
};

function rowKey(row: SavedSecret): string {
	return `${row.scope}|${row.workspace}|${row.name}`;
}

function expiryText(row: SavedSecret, t: (key: "savedOnUse" | "savedNeverExpires") => string): string {
	if (row.expiresAt === null) return row.lifetime === "once" ? t("savedOnUse") : t("savedNeverExpires");
	return new Date(row.expiresAt).toLocaleString();
}

export type SavedSecretsScreenProps = {
	readonly rows: readonly SavedSecret[] | undefined;
	readonly loading: boolean;
	readonly refreshing: boolean;
	readonly removing: boolean;
	readonly error: string | undefined;
	readonly actionError: string | undefined;
	readonly onRefresh: () => void;
	readonly onRemove: (row: SavedSecret) => Promise<boolean>;
};

/** The saved-secrets page's content: title, refresh, loading/empty/error states and rows with remove. */
export function SavedSecretsScreen({
	rows,
	loading,
	refreshing,
	removing,
	error,
	actionError,
	onRefresh,
	onRemove,
}: SavedSecretsScreenProps) {
	const { t } = useMessages(messages);
	const [confirming, setConfirming] = useState<SavedSecret>();
	const busy = refreshing || removing;
	return (
		<>
			<header className="flex items-start justify-between gap-4">
				<div className="flex min-w-0 flex-col gap-1">
					<h1 className="flex items-baseline gap-2 text-lg font-medium">
						{t("savedTitle")}
						{rows !== undefined && rows.length > 0 && (
							<span className="text-sm font-normal text-muted-foreground tabular-nums">{rows.length}</span>
						)}
					</h1>
					<p className="text-sm text-pretty text-muted-foreground" data-secrets-count={rows?.length}>
						{t("savedSubtitle")}
					</p>
				</div>
				<Button
					aria-busy={refreshing}
					aria-label={t(refreshing ? "savedRefreshing" : "savedRefresh")}
					data-secrets-refresh=""
					disabled={loading || busy}
					onClick={onRefresh}
					size="icon-sm"
					title={t("savedRefresh")}
					variant="ghost"
				>
					<RefreshCwIcon className={cn(refreshing && "animate-spin")} />
				</Button>
			</header>
			{error !== undefined && (
				<div className="flex flex-col items-start gap-2">
					<ErrorLine text={error} />
					<Button data-secrets-retry="" onClick={onRefresh} size="sm" variant="outline">
						{t("savedRetry")}
					</Button>
				</div>
			)}
			<ErrorLine text={actionError} />
			{rows === undefined && loading ? (
				<Loading />
			) : rows === undefined ? null : rows.length === 0 ? (
				<Empty data-secrets-empty="">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<KeyRoundIcon />
						</EmptyMedia>
						<EmptyTitle>{t("savedEmpty")}</EmptyTitle>
						<EmptyDescription>{t("savedEmptyHint")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<ul className="-mx-2.5 flex flex-col">
					{rows.map((row) => (
						<Item asChild data-secret-row={rowKey(row)} key={rowKey(row)} size="xs">
							<li className="pointer-fine:hover:bg-muted/60">
								<ItemContent className="min-w-0">
									<ItemTitle className="max-w-full">
										<span className="truncate font-mono text-[13px]" data-secret-row-name="">
											{row.name}
										</span>
										<Badge data-secret-row-scope={row.scope} variant="secondary">
											{t(SCOPE_LABEL[row.scope])}
										</Badge>
									</ItemTitle>
									<ItemDescription className="line-clamp-none [&>*+*]:before:mx-1.5 [&>*+*]:before:content-['·']">
										{row.scope !== "global" && row.location !== "" && <span data-secret-row-location="">{row.location}</span>}
										<span data-secret-row-lifetime={row.lifetime}>{t(LIFETIME_LABEL[row.lifetime])}</span>
										<span className="tabular-nums" data-secret-row-expiry={row.expiresAt === null ? "none" : String(row.expiresAt)}>
											{row.expiresAt === null ? expiryText(row, t) : `${t("savedExpires")} ${expiryText(row, t)}`}
										</span>
									</ItemDescription>
								</ItemContent>
								<ItemActions>
									<Button
										aria-label={`${t("savedRemove")} ${row.name}`}
										className="text-muted-foreground"
										data-secret-remove=""
										disabled={busy}
										onClick={() => setConfirming(row)}
										size="sm"
										variant="ghost"
									>
										{t("savedRemove")}
									</Button>
								</ItemActions>
							</li>
						</Item>
					))}
				</ul>
			)}
			<Dialog onOpenChange={(open: boolean) => open || setConfirming(undefined)} open={confirming !== undefined}>
				{confirming && (
					<DialogContent className="font-sans sm:max-w-md" data-secret-confirm={rowKey(confirming)}>
						<DialogHeader>
							<DialogTitle>
								{t("savedRemove")} {confirming.name}
							</DialogTitle>
							<DialogDescription>{t("savedRemoveConfirm")}</DialogDescription>
						</DialogHeader>
						<DialogFooter>
							<Button data-secret-remove-cancel="" onClick={() => setConfirming(undefined)} variant="ghost">
								{t("savedRemoveCancel")}
							</Button>
							<Button
								data-secret-remove-confirm=""
								onClick={() => {
									setConfirming(undefined);
									void onRemove(confirming);
								}}
								variant="destructive"
							>
								{t("savedRemoveYes")}
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>
		</>
	);
}

function Loading() {
	const { t } = useMessages(messages);
	return (
		<p className="flex items-center gap-2 text-sm text-muted-foreground" data-secrets-loading="">
			<Spinner className="size-3.5" />
			{t("savedLoading")}
		</p>
	);
}

function Said({ children }: { readonly children: ReactNode }) {
	return (
		<Empty>
			<EmptyHeader>
				<EmptyDescription>{children}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	);
}

/** The saved-secrets app: owners see the page; others see why not. */
export function SecretsAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return (
			<SecretsPage away="not-owner">
				<Said>{t("savedOnlyOwners")}</Said>
			</SecretsPage>
		);
	}
	return <OwnerBoard />;
}

function OwnerBoard() {
	const { t } = useMessages(messages);
	const board = useHeld(SecretsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const remove = useAction(boardRef);
	const [rows, setRows] = useState<SavedSecret[] | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | undefined>(undefined);
	const [actionError, setActionError] = useState<string | undefined>(undefined);

	useEffect(() => {
		if (boardRef === undefined) return;
		let cancelled = false;
		void load
			.run((ctx) => boardRef.list({}, ctx))
			.then((result) => {
				if (cancelled) return;
				if (result.kind === "done") {
					setRows(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
		return () => {
			cancelled = true;
		};
		// `load.run` stays one function for the visit: depending on `load` itself would rerun on every pending flip and loop.
	}, [boardRef, load.run]);

	if (board.kind === "loading") {
		return (
			<SecretsPage>
				<Loading />
			</SecretsPage>
		);
	}
	if (board.kind === "failed") {
		return (
			<SecretsPage>
				<ErrorLine text={board.error} />
			</SecretsPage>
		);
	}
	if (board.kind === "unavailable") {
		return (
			<SecretsPage>
				<Said>{board.why ?? t("savedNotAvailable")}</Said>
			</SecretsPage>
		);
	}

	const onRefresh = () => {
		if (boardRef === undefined || load.pending || remove.pending) return;
		void load
			.run((ctx) => boardRef.list({}, ctx))
			.then((result) => {
				if (result.kind === "done") {
					setRows(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
	};

	const onRemove = async (row: SavedSecret): Promise<boolean> => {
		if (boardRef === undefined) return false;
		const result = await remove.run(async (ctx) => {
			const removed = await boardRef.remove({ scope: row.scope, workspace: row.workspace, name: row.name }, ctx);
			if (!removed) return false;
			return await boardRef.list({}, ctx);
		});
		if (result.kind === "done") {
			if (result.value === false) {
				setActionError(t("savedRemoveFailed"));
				return false;
			}
			setRows(result.value);
			setActionError(undefined);
			return true;
		}
		if (result.kind === "failed") setActionError(result.error);
		else setActionError(t("savedActionBusy"));
		return false;
	};

	return (
		<SecretsPage>
			<SavedSecretsScreen
				actionError={actionError}
				error={loadError}
				loading={rows === undefined}
				onRefresh={onRefresh}
				onRemove={onRemove}
				refreshing={load.pending}
				removing={remove.pending}
				rows={rows}
			/>
		</SecretsPage>
	);
}

/** The app's top-left back control: back to Coding on the current target, or Home at home. */
function SecretsBackButton() {
	const { t } = useMessages(messages);
	const route = useRoute();
	const links = useLinks();
	const href = useLinkHref();
	const label = (
		<>
			<ArrowLeftIcon data-icon="inline-start" />
			{t("savedBack")}
		</>
	);
	return route.kind === "target" || route.kind === "at" ? (
		<Button data-secrets-back="" onClick={() => links.open(route.target, { kind: "app", app: CodingApp })} size="sm" variant="ghost">
			{label}
		</Button>
	) : (
		<Button asChild data-secrets-back="" size="sm" variant="ghost">
			<a href={href(homePath([]))}>{label}</a>
		</Button>
	);
}

/** The app page: the top-left back control and the centered content column. */
function SecretsPage({ children, away }: { readonly children: ReactNode; readonly away?: string }) {
	return (
		<main className="contents" data-secrets-app="" data-secrets-away={away} data-ui="secrets">
			<div className="flex min-h-full w-full flex-col font-sans text-sm text-foreground">
				<div className="p-2 text-muted-foreground">
					<SecretsBackButton />
				</div>
				<div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-2 pb-8 select-text" data-selectable="">
					{children}
				</div>
			</div>
		</main>
	);
}
