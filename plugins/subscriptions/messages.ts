import { subscriptionsPlugin } from "./plugin.ts";

export const messages = subscriptionsPlugin.messages({
	en: {
		title: "Subscriptions",
		railShowLabel: "Show subscriptions in the sidebar",
		railShowDescription: "Off, they fold into a small ring at the sidebar's foot.",
		commandOpenPane: "Open subscriptions pane",
		commandToggleSidebar: "Toggle sidebar subscriptions",
		commandOpenSettings: "Open subscriptions settings…",
		refreshLabel: "Refresh",
		openPaneLabel: "Open beside the chat",
		showSidebarPane: "Show in sidebar",
		hideSidebarPane: "Hide from sidebar",
		unavailable: "Unavailable",
		ownersOnly: "Only this Pi's owners see its subscriptions.",
		viewChatGPTUsage: "Open ChatGPT usage",
		noAccounts: "No limits to show",
		noAccountsHint: "Sign in to a model provider that has a plan or prepaid credit.",
		checked: (at: string) => `Checked ${at}`,
		lastChecked: (at: string) => `Last checked ${at}`,
		unusedLimits: (count: number) => `${count} unused ${count === 1 ? "limit" : "limits"}`,
		otherAllowances: "Other allowances",
		noMetered: "This provider reports no usage.",
	},
});
