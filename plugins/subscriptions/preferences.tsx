import { CheckRow, RowList, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { RailPanelPreference } from "./contract.ts";
import { ErrorLine } from "./kit/kit.js";
import { messages } from "./messages.ts";

export function SubscriptionsPreferences() {
	const { t } = useMessages(messages);
	const [shown, setShown] = usePreference(RailPanelPreference);
	const action = useAction();
	return (
		<div data-subscriptions-settings="">
			<RowList>
				<CheckRow
					checked={shown}
					data={{ "data-subscriptions-rail-checkbox": "" }}
					description={t("railShowDescription")}
					disabled={action.pending}
					label={t("railShowLabel")}
					onChange={(next) => void action.run((ctx) => setShown(next, ctx))}
				/>
			</RowList>
			<div data-ui="subscriptions">
				<ErrorLine text={action.error} />
			</div>
		</div>
	);
}
