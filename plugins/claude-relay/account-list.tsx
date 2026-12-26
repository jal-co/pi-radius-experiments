import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { type Access, useAction, useMessages, useThings, useWatch } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { AccountRow } from "./account-row.tsx";
import { MAX_ACCOUNTS, type RelayModels } from "./contract.ts";
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	ErrorLine,
	ItemGroup,
	PlusIcon,
	portalRoot,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { standing } from "./standing.ts";

type Editing = NonNullable<Access<typeof RelayModels.contract, "editAccounts">>;

const ANTHROPIC = "pi.providers.anthropic";
const MINUTE_MS = 60_000;

/** The accounts in their order, with whose turn it is and what keeps the others out. */
export function AccountList({ editing, workspace }: { readonly editing: Editing; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const accounts = useWatch(editing.accounts);
	const things = useThings(workspace, { kind: ModelProvider });
	const action = useAction(editing);
	const now = useNow();
	const add = useRef<HTMLButtonElement>(null);
	if (accounts === undefined) return null;
	const signIns = (things.kind === "ready" ? things.rows : []).flatMap((row) => {
		const id = idOf(ModelProvider, row);
		return row.kind === ANTHROPIC && id !== undefined ? [{ id, name: row.name }] : [];
	});
	const order = accounts.map(({ account }) => account);
	const left = signIns.filter(({ id }) => !order.includes(id));
	const active = accounts.find((account) => standing(account, now) === "ready")?.account;
	const set = (next: readonly ProviderId[]) => {
		if (action.pending) return;
		void action.run((ctx) => editing.setAccounts({ accounts: [...next] }, ctx));
	};
	const moved = (from: number, to: number) => {
		const next = order.toSpliced(from, 1);
		return next.toSpliced(to, 0, order[from]!);
	};
	return (
		<div data-ui="relay">
			<section aria-busy={action.pending} className="mb-8 flex flex-col gap-3 font-sans" data-relay-accounts="">
				<div className="flex min-h-8 flex-wrap items-center justify-between gap-2 px-1.5">
					<h3 className="text-sm font-medium text-muted-foreground">{t("accounts")}</h3>
					<div className="flex gap-2">
						{order.length === 0 ? null : (
							<Button
								onClick={() => {
									if (!action.pending) void action.run((ctx) => editing.checkAccounts({}, ctx));
								}}
								size="sm"
								variant="ghost"
							>
								{t("check")}
							</Button>
						)}
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button ref={add} disabled={order.length >= MAX_ACCOUNTS} size="sm" variant="outline">
									<PlusIcon aria-hidden="true" />
									{t("add")}
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" container={portalRoot()}>
								{left.length === 0 ? <DropdownMenuItem disabled>{t("allAdded")}</DropdownMenuItem> : null}
								{left.map(({ id, name }) => (
									<DropdownMenuItem key={id} onSelect={() => set([...order, id])}>
										<span className="truncate">{name}</span>
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>
				{accounts.length === 0 ? (
					<p className="px-1.5 text-sm">{t("empty")}</p>
				) : (
					<ItemGroup className="gap-2">
						{accounts.map((account, index) => (
							<AccountRow
								account={account}
								active={account.account === active}
								down={index === order.length - 1 ? undefined : () => set(moved(index, index + 1))}
								key={account.account}
								name={signIns.find(({ id }) => id === account.account)?.name ?? t("unnamed")}
								now={now}
								remove={() => {
									// The pressed button goes with its row.
									add.current?.focus();
									set(order.toSpliced(index, 1));
								}}
								up={index === 0 ? undefined : () => set(moved(index, index - 1))}
							/>
						))}
					</ItemGroup>
				)}
				<ErrorLine text={action.error} />
				<p className="px-1.5 text-sm text-muted-foreground">{t("about")}</p>
			</section>
		</div>
	);
}

/** The time, again each minute: a limit ends without anyone telling. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}
