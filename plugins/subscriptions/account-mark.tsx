import type { KindName } from "@earendil-works/pi-roam/v1";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { ClaudeMark } from "./claude-mark.tsx";
import type { SubscriptionAccount } from "./contract.ts";

export function AccountMark({ account, size = 16 }: { readonly account: SubscriptionAccount; readonly size?: number }) {
	if (account.provider === "anthropic") return <ClaudeMark size={size} />;
	const kind = account.thingKind ?? (`pi.providers.${account.provider}` as KindName);
	return <ProviderMark kind={kind} name={account.accountName} size={`${size}px`} />;
}
