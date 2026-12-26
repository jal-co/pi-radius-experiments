import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { Button, cn, RefreshCwIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";

export function RefreshButton({ loading, onRefresh }: { readonly loading: boolean; readonly onRefresh: () => void }) {
	const { t } = useMessages(messages);
	return (
		<Button
			aria-label={t("refreshLabel")}
			className="text-muted-foreground"
			data-subscriptions-refresh=""
			onClick={onRefresh}
			size="icon-sm"
			title={t("refreshLabel")}
			variant="ghost"
		>
			<RefreshCwIcon className={cn(loading && "animate-spin")} />
		</Button>
	);
}
