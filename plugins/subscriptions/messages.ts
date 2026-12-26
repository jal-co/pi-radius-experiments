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
		creditsOffLabel: "Move chats here at a limit",
		creditsOffAbout:
			"When another Claude account hits its limit. Turn on only if usage credits are off for this one.",
		creditsOnAbout: "Anthropic says extra usage is on, so chats never move here by themselves.",
		noMetered: "This provider reports no usage.",
	},
});
