import type { KindName } from "@earendil-works/pi-roam/v1";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { ClaudeMark } from "./claude-mark.tsx";
import type { SubscriptionAccount } from "./contract.ts";

export function AccountMark({ account, size = 16 }: { readonly account: SubscriptionAccount; readonly size?: number }) {
	if (account.provider === "anthropic") return <ClaudeMark size={size} />;
	const kind = account.thingKind ?? (`pi.providers.${account.provider}` as KindName);
	return (
		// A kit button makes the icons in it 16px, so the mark takes its size from here.
		<span className="shrink-0 [&_svg]:block [&_svg]:size-full!" style={{ width: size, height: size }}>
			<ProviderMark kind={kind} name={account.accountName} size={`${size}px`} />
		</span>
	);
}
