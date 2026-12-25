// The provider on its Settings page: whether it works, each account and how much of its plan is used, the accounts'
// editor for its Admins, its models, and what the command is.
import { defineFacet, NO_TIME, Translations } from "@earendil-works/pi-roam/v1";
import {
	Components,
	componentOf,
	RowHeading,
	RowList,
	type ThingSettingsProps,
	thingPage,
	useAction,
	useMessages,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { ModelsRefreshedRow, ModelsRow } from "@earendil-works/pi-roam/v1/web/providers";
import { AccountRows } from "./account-rows.tsx";
import { AccountsEditor } from "./accounts-editor.tsx";
import { ClaudeMark } from "./claude-mark.tsx";
import { PoolModels } from "./contract.ts";
import { FromPool } from "./for-home.ts";
import { ErrorLine } from "./kit/kit.js";
import "./kit/kit.css";
import { Limits } from "./limits.tsx";
import { messages } from "./messages.ts";

const READ = ["info", "models", "modelsRefreshedAt", "accounts", "about", "pool"] as const;

export default defineFacet((_host, self) => {
	thingPage(self, PoolModels, {
		title: messages.message("kindTitle"),
		icon: ClaudeMark,
		views: [],
		configuration: true,
		status: { component: Status, read: ["pool", "accounts"] },
		settings: { component: Settings, read: READ },
	});
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(FromPool, Limits)]);
});

function Status({ held }: ThingSettingsProps<typeof PoolModels, readonly ["pool", "accounts"]>) {
	const { t } = useMessages(messages);
	const { pool, accounts } = held.data;
	const now = Date.now();
	const ready = accounts.filter(
		({ state, until }) => state === "ready" || state === "unknown" || (state === "cooling" && until <= now),
	).length;
	const said =
		pool.state === "ready"
			? t("ready", ready, accounts.length)
			: pool.state === "conflict"
				? t("conflict", pool.variables.join(", "))
				: t(pool.state);
	return (
		<span data-pool-status={pool.state} data-ui="pool">
			{said}
		</span>
	);
}

function Settings({ held, readOnly }: ThingSettingsProps<typeof PoolModels, typeof READ>) {
	const { t } = useMessages(messages);
	const { info, models, modelsRefreshedAt, accounts, about } = held.data;
	const refresh = readOnly ? undefined : held.can.manage?.refreshModels;
	const action = useAction(held.can.manage);
	const editing = readOnly ? undefined : held.can.editAccounts;
	const sources = useWatch(editing?.sources);
	return (
		<>
			<AccountRows accounts={accounts} credits={about.credits}>
				{editing === undefined || sources === undefined ? null : (
					<AccountsEditor editing={editing} sources={sources} />
				)}
			</AccountRows>
			<RowHeading>{t("details")}</RowHeading>
			<RowList>
				<ModelsRow models={models.rows} providerName={info.providerName} />
				<ModelsRefreshedRow
					refreshedAt={modelsRefreshedAt}
					refresh={refresh && { run: () => void action.run((ctx) => refresh({}, ctx)), pending: action.pending }}
				/>
				{about.checkedAt === NO_TIME ? null : (
					<ValueRow label={t("checked")} value={t("checkedAt", about.checkedAt)} />
				)}
				{about.version === "" ? null : <ValueRow label={t("command")} value={about.version} />}
			</RowList>
			<div data-ui="pool">
				<ErrorLine text={action.error} />
			</div>
		</>
	);
}
