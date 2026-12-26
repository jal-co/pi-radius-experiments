import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	RowHeading,
	RowList,
	type ThingSettingsProps,
	thingPage,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { ModelsRefreshedRow, ModelsRow, PromptCacheSettings } from "@earendil-works/pi-roam/v1/web/providers";
import { AccountList } from "./account-list.tsx";
import { ClaudeMark } from "./claude-mark.tsx";
import { RelayModels } from "./contract.ts";
import { ErrorLine } from "./kit/kit.js";
import "./kit/kit.css";
import { messages } from "./messages.ts";

const READ = ["info", "models", "modelsRefreshedAt", "promptCache"] as const;
const STATUS = ["info", "models"] as const;

export default defineFacet((_host, self) => {
	thingPage(self, RelayModels, {
		title: messages.message("kindTitle"),
		icon: ClaudeMark,
		views: [],
		configuration: true,
		status: { component: Status, read: STATUS },
		settings: { component: Settings, read: READ },
	});
	self.contribute(Translations, messages.translations);
});

function Status({ held }: ThingSettingsProps<typeof RelayModels, typeof STATUS>) {
	const { t } = useMessages(messages);
	const { info, models } = held.data;
	return <span>{info.status === "signedIn" ? t("statusOn", models.rows.length) : t("statusEmpty")}</span>;
}

function Settings({ held, readOnly, thing, workspace }: ThingSettingsProps<typeof RelayModels, typeof READ>) {
	const { t } = useMessages(messages);
	const { info, models, modelsRefreshedAt, promptCache } = held.data;
	const manage = readOnly ? undefined : held.can.manage;
	const refreshing = useAction(manage);
	const refresh = modelsRefreshedAt.kind === "none" ? undefined : manage?.refreshModels;
	const editing = readOnly ? undefined : held.can.editAccounts;
	return (
		<>
			{editing === undefined ? null : <AccountList editing={editing} workspace={workspace} />}
			<RowHeading>{t("details")}</RowHeading>
			<RowList>
				<ModelsRow models={models.rows} providerName={info.providerName} />
				<ModelsRefreshedRow
					refreshedAt={modelsRefreshedAt}
					refresh={
						refresh && {
							run: () => void refreshing.run((ctx) => refresh({}, ctx)),
							pending: refreshing.pending,
						}
					}
				/>
			</RowList>
			<div data-ui="relay">
				<ErrorLine text={refreshing.error} />
			</div>
			<PromptCacheSettings promptCache={promptCache} provider={thing} set={manage?.setPromptCache} />
		</>
	);
}
