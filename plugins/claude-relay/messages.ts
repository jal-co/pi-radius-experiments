import { formatTime } from "@earendil-works/pi-roam/v1";
import { relayPlugin } from "./plugin.ts";

const MOMENT: Intl.DateTimeFormatOptions = {
	weekday: "short",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};

export const messages = relayPlugin.messages({
	en: {
		kindTitle: "Claude relay",
		tickAccounts: "Change the accounts",
		statusEmpty: "No accounts yet",
		statusOn: (models: number) => (models === 0 ? "No models from the first account" : "Set up"),
		noSignIn: "Claude relay has no sign-in. Sign in to Anthropic, then add that account in its Settings.",
		noRefresh: "The first account has no models to refresh.",
		ownersOnly: "Only an owner of this Pi can change these accounts.",
		notSubscription: "This isn't a Claude subscription's sign-in. API keys and custom addresses can't be used here.",
		accounts: "Accounts",
		about: "Chats use the first account that is ready. At its plan's limit the next one takes over, until it resets. An account with extra usage on is never used.",
		empty: "Add the Anthropic sign-ins to use, in the order you want.",
		add: "Add account",
		allAdded: "Every Anthropic sign-in is added",
		check: "Check again",
		unnamed: "Account no longer here",
		up: (name: string) => `Move ${name} up`,
		down: (name: string) => `Move ${name} down`,
		remove: (name: string) => `Remove ${name}`,
		active: "Active",
		ready: "Ready",
		limited: (until: number) => `At its limit. Resets ${formatTime(until, MOMENT)}`,
		paid: "Not used: extra usage is on",
		unconfirmed: "Not used: extra usage not confirmed off",
		signIn: "Sign in again",
		gone: "No longer on this Pi",
		badKind: "Not a subscription",
		details: "Details",
	},
});
