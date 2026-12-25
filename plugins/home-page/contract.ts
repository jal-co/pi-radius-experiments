// The app, and the sessions it lists: a page of the newest, and a page of those that may need the person or are at
// work, which can be older than the newest page.
import { anyOf, attention, unread } from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { homePagePlugin } from "./plugin.ts";

export const HomePageApp = homePagePlugin.app("app");

const SESSIONS = { kinds: [SessionWorkspace], depth: "below" } as const;

export const RecentSessions = homePagePlugin.selection("recent", {
	...SESSIONS,
	sort: [{ by: "touchedAt", dir: "desc" }],
});

export const OpenSessions = homePagePlugin.selection("open", {
	...SESSIONS,
	where: anyOf(attention("working", "failed", "needs-you"), unread(ReadAt, SessionSummary.field("answeredAt"))),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
