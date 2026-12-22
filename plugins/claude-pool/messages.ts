import { formatNumber, formatTime } from "@earendil-works/pi-roam/v1";
import { poolPlugin } from "./plugin.ts";

const MOMENT: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
const DAY: Intl.DateTimeFormatOptions = {
	weekday: "short",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};
const PERCENT: Intl.NumberFormatOptions = { style: "percent", maximumFractionDigits: 0 };

/** The command's own word for something, as a name: `some_team` is "Some team". */
const named = (word: string) => word.slice(0, 1).toUpperCase() + word.slice(1).replaceAll("_", " ");

const PROBLEMS = {
	none: "",
	noOp: "No op command on the PATH of this machine's login shell",
	timeout: "op took longer than 10 seconds",
	failed: "op couldn't read it: check the reference and op's access to the vault",
	empty: "Its field in 1Password is empty",
	duplicate: "Same token as another account",
} as const;

export const messages = poolPlugin.messages({
	en: {
		kindTitle: "Claude (pool)",
		tickAccounts: "Change the accounts",
		checking: "Looking for the claude command…",
		ready: (ready: number, all: number) =>
			ready === all ? `${all === 1 ? "1 account" : `${all} accounts`} ready` : `${ready} of ${all} accounts ready`,
		missing: "No claude command on the PATH of this machine's login shell",
		noAccounts: "No accounts yet",
		noAccountsHere: "No accounts yet. Each one is a Claude subscription's token in 1Password.",
		unreadable: "No account's token could be read from 1Password",
		unknown: "The claude command didn't answer",
		conflict: (variables: string) =>
			`This Pi was started with ${variables}, which makes claude log in or be paid another way. Start it without`,
		noSignIn: "Claude (pool) has no sign-in: add accounts in its Settings",
		noModels: "The claude command didn't list its models. Try again later.",
		sameName: "Two accounts have the same name.",
		sameRef: "Two accounts have the same reference.",
		accounts: "Accounts",
		accountsNote:
			"New sessions take turns, and each stays on its account. If an account's limit is reached or its token is refused before the answer starts, the request moves to the next one.",
		stateUnknown: "Not used yet",
		stateReady: "Ready",
		stateCooling: (until: number) => `Limit reached · back ${formatTime(until, DAY)}`,
		stateRefused: "Token refused · replace it in 1Password",
		problem: (problem: keyof typeof PROBLEMS) => PROBLEMS[problem],
		lastUsed: (at: number) => `Last answered ${formatTime(at, DAY)}`,
		limit: (name: string) => {
			if (name === "five_hour") return "5-hour limit";
			if (name === "seven_day") return "Weekly limit";
			if (name === "seven_day_overage_included") return "Weekly limit, some models";
			return name.startsWith("seven_day_") ? `Weekly limit, ${named(name.slice(10))}` : named(name);
		},
		used: (share: number) => `${formatNumber(share, PERCENT)} used`,
		reached: "Limit reached",
		resetsToday: (at: number) => `Resets at ${formatTime(at)}`,
		resets: (at: number) => `Resets ${formatTime(at, DAY)}`,
		hasReset: "Has reset, nothing reported since",
		noUsage: "Its limits show after its first answer.",
		counts: "Requests count against each account's plan.",
		countsAndStops:
			"Requests count against each account's plan. If one is charged to paid usage credits instead, the session stops.",
		edit: "Edit accounts",
		editTitle: "Accounts",
		editNote:
			"Each account is a Claude subscription's token from claude setup-token, kept in 1Password. Give the reference to its field, never the token: this Pi reads it with op.",
		name: "Name",
		namePlaceholder: "claude-sub-1",
		reference: "1Password reference",
		referencePlaceholder: "op://vault/item/credential",
		addAccount: "Add account",
		remove: (name: string) => `Remove ${name === "" ? "this account" : name}`,
		save: "Save",
		cancel: "Cancel",
		badName: "Lowercase letters, digits, - and _",
		badReference: "An op:// reference: op://vault/item/field",
		details: "Details",
		command: "claude command",
		checked: "Last checked",
		checkedAt: (at: number) => formatTime(at, MOMENT),
	},
});
