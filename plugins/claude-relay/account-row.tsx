import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	ArrowDownIcon,
	ArrowUpIcon,
	Button,
	cn,
	Item,
	ItemActions,
	ItemContent,
	ItemTitle,
	Trash2Icon,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import { type Account, type Standing, standing } from "./standing.ts";

const TONE: Partial<Record<Standing | "active", string>> = {
	active: "text-success",
	limited: "text-warning",
	paid: "text-destructive",
	signIn: "text-destructive",
	gone: "text-destructive",
	notSubscription: "text-destructive",
};

export function AccountRow({
	account,
	active,
	name,
	now,
	up,
	down,
	remove,
}: {
	readonly account: Account;
	readonly active: boolean;
	readonly name: string;
	readonly now: number;
	readonly up: (() => void) | undefined;
	readonly down: (() => void) | undefined;
	readonly remove: () => void;
}) {
	const { t } = useMessages(messages);
	const stands = active ? "active" : standing(account, now);
	return (
		<Item data-relay-account={account.account} data-standing={stands} role="listitem" size="sm" variant="outline">
			<ItemContent className="min-w-0 basis-40">
				<ItemTitle className="break-words">{name}</ItemTitle>
				<p className={cn("text-sm text-muted-foreground", TONE[stands])}>
					{stands === "limited"
						? t("limited", account.exhaustedUntil)
						: t(stands === "notSubscription" ? "badKind" : stands)}
				</p>
			</ItemContent>
			<ItemActions className="gap-1">
				<Button
					aria-disabled={!up}
					className="aria-disabled:opacity-40"
					aria-label={t("up", name)}
					onClick={up}
					size="icon-sm"
					variant="ghost"
				>
					<ArrowUpIcon />
				</Button>
				<Button
					aria-disabled={!down}
					className="aria-disabled:opacity-40"
					aria-label={t("down", name)}
					onClick={down}
					size="icon-sm"
					variant="ghost"
				>
					<ArrowDownIcon />
				</Button>
				<Button aria-label={t("remove", name)} onClick={remove} size="icon-sm" variant="ghost">
					<Trash2Icon />
				</Button>
			</ItemActions>
		</Item>
	);
}
