import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	orderAccountsByActive,
	SessionActiveProviderProbe,
	selectFeaturedAccount,
	useDomChatContext,
} from "./active-chat.tsx";
import { FootGauge } from "./foot-gauge.tsx";
import { FootGaugeSlot } from "./foot-gauge-slot.tsx";
import type { LimitsActions } from "./limits-popover.tsx";
import { useRailSlots } from "./rail-slot.ts";
import { usePaneOpener } from "./session-opener.ts";
import { SidebarLimits } from "./sidebar-limits.tsx";
import { useSubscriptionsData } from "./usage-data.ts";

/** Below 20, where PowerToys docks its meters in the same place. */
const DOCK_ORDER = 10;

/** Draws the lines above each sidebar's foot, or the gauge in it. */
export function Sidebar({ shown, onToggle }: { readonly shown: boolean; readonly onToggle: () => void }) {
	const chat = useDomChatContext();
	const [sessionProvider, setSessionProvider] = useState<ProviderId>();
	const provider = chat.session === undefined ? undefined : sessionProvider;
	const { accounts, loading, now, refresh, refreshProvider } = useSubscriptionsData(true);
	const featured = selectFeaturedAccount(accounts, provider, chat.pickerProviderLabel);
	const mounts = useRailSlots("subscriptions", DOCK_ORDER);
	const openPane = usePaneOpener();

	const known = provider !== undefined || chat.pickerProviderLabel !== undefined;
	const active = known ? featured?.providerId : undefined;
	const refreshed = useRef<ProviderId>(undefined);
	useEffect(() => {
		if (!known) return;
		if (active !== undefined && active !== refreshed.current) refreshProvider(active);
		refreshed.current = active;
	}, [active, known, refreshProvider]);

	const actions: LimitsActions = { loading, refresh, inSidebar: shown, toggleSidebar: onToggle, openPane };
	return (
		<>
			{chat.session === undefined ? null : (
				<SessionActiveProviderProbe
					focusedPaneTitle={chat.focusedPaneTitle}
					onProvider={setSessionProvider}
					session={chat.session}
				/>
			)}
			{accounts.length === 0
				? null
				: mounts.map(({ id, slot, footer, collapsed }) => (
						<Fragment key={id}>
							{shown && !collapsed ? (
								createPortal(
									<div data-ui="subscriptions">
										<SidebarLimits accounts={accounts} actions={actions} now={now} />
									</div>,
									slot,
								)
							) : (
								<FootGaugeSlot footer={footer}>
									<span data-ui="subscriptions">
										<FootGauge
											accounts={orderAccountsByActive(accounts, featured?.providerId)}
											actions={actions}
											collapsed={collapsed}
											featured={featured}
											now={now}
										/>
									</span>
								</FootGaugeSlot>
							)}
						</Fragment>
					))}
		</>
	);
}
