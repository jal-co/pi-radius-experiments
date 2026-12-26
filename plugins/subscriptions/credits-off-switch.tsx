import { useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId } from "react";
import { type SubscriptionAccount, Subscriptions } from "./contract.ts";
import { ErrorLine, Switch } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { paysPastLimits } from "./next-account.ts";
import { showCreditsOff } from "./usage-data.ts";

const NOTHING_READ = [] as const;

/** Lets chats move to a Claude account at a limit, once an owner says that it has credits off. */
export function CreditsOffSwitch({ account }: { readonly account: SubscriptionAccount }) {
	const { t } = useMessages(messages);
	const id = useId();
	const hold = useHeld(Subscriptions, {}, NOTHING_READ);
	const action = useAction();
	const client = hold.kind === "ready" ? hold.held.plain : undefined;
	const { providerId } = account;
	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center justify-between gap-3">
				<label className="flex-1 text-xs font-medium" htmlFor={id}>
					{t("creditsOffLabel")}
				</label>
				<Switch
					aria-describedby={`${id}-about`}
					checked={account.creditsOff === true}
					data-subscriptions-credits-off=""
					aria-busy={action.pending}
					disabled={client === undefined}
					id={id}
					onCheckedChange={(creditsOff: boolean) => {
						// Disabled while it saves, it would lose the keyboard's focus.
						if (action.pending) return;
						void action.run(async (ctx) => {
							await client?.setCreditsOff({ providerId, creditsOff }, ctx);
							showCreditsOff({ providerId, creditsOff });
						});
					}}
				/>
			</div>
			<p className="text-xs text-muted-foreground" id={`${id}-about`}>
				{t(paysPastLimits(account) ? "creditsOnAbout" : "creditsOffAbout")}
			</p>
			<ErrorLine text={action.error} />
		</div>
	);
}
