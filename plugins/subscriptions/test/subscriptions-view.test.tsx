import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, deny, type KindName } from "@earendil-works/pi-roam/v1";
import { PiKeys } from "@earendil-works/pi-roam/v1/commands";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, type PageStandInsOptions, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { selectFeaturedAccount } from "../active-chat.tsx";
import { type CreditsOffMark, RailPanelPreference, type SubscriptionAccount, Subscriptions } from "../contract.ts";
import subscriptionsWeb from "../web.tsx";

const pi = ids.workspace("pi");
const ownerPerson = ids.person("owner");

const copilotId = ids.thing("copilot", ModelProvider);
const radiusId = ids.thing("radius", ModelProvider);

const COPILOT_ACCOUNT: SubscriptionAccount = {
	providerId: copilotId,
	thingKind: "pi.providers.github-copilot" as KindName,
	accountName: "GitHub Copilot",
	provider: "github-copilot",
	stale: false,
	error: null,
	usage: {
		plan: "individual_pro",
		checkedAt: "2026-12-23T16:00:00Z",
		allowed: true,
		limitReached: false,
		windows: [
			{
				limitName: "Premium requests",
				meteredFeature: null,
				kind: "primary",
				usedPercent: 35,
				durationSeconds: 2_592_000,
				resetsAt: "2027-01-01T00:00:00Z",
			},
		],
	},
};

const RADIUS_ACCOUNT: SubscriptionAccount = {
	providerId: radiusId,
	thingKind: "pi.providers.radius" as KindName,
	accountName: "Radius Credits",
	provider: "radius",
	stale: false,
	error: null,
	usage: {
		plan: null,
		checkedAt: "2026-12-23T16:00:00Z",
		allowed: null,
		limitReached: null,
		windows: [],
		balance: { currency: "USD", available: 84.2, monthSpend: 15.8 },
	},
};

function Root() {
	const Page = useRegistry(PageRoot);
	return Page === undefined ? null : <Page />;
}

let page: PageStandIns | undefined;
let servedAccounts: SubscriptionAccount[] = [];
let listCalls = 0;
let marks: CreditsOffMark[] = [];

async function startPage(
	accounts: SubscriptionAccount[],
	address = "/?modal=pi.chrome.me/subscriptions",
	viewport?: PageStandInsOptions["viewport"],
) {
	servedAccounts = accounts;
	listCalls = 0;
	marks = [];
	page = await pageStandIns(
		{
			as: { person: ownerPerson, name: "Alex", owner: true },
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
			},
			serve: [
				{
					serve: (host) => {
						host.serve(PiKeys, () => ({ keys: constant({}), admin: constant({}) }), {
							admit: (_params, principal) =>
								constant(
									principal.kind === "person" ? allow({ person: principal.person }) : deny("Signed out"),
								),
						});
						host.serve(
							ControlPlugins,
							() => {
								throw new Error("Plugin management is outside this fixture");
							},
							{ admit: () => constant(deny("Plugin management is outside this fixture")) },
						);
						host.serve(
							Subscriptions,
							() => ({
								list: async ({ providerId }) => {
									listCalls++;
									const filtered =
										providerId !== undefined
											? servedAccounts.filter((a) => a.providerId === providerId)
											: servedAccounts;
									return { accounts: filtered };
								},
								setCreditsOff: async (mark) => {
									marks.push(mark);
									return null;
								},
							}),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			preferences: [[RailPanelPreference, true]],
			builtIns: [
				"things",
				"chrome",
				"commands",
				"preferences",
				"providers",
				"sessions",
				"transcript",
				"mentions",
				"layout",
				"coding",
			],
			facets: [{ name: "jalco.subscriptions", facet: subscriptionsWeb }],
			address,
			viewport,
		},
		context,
	);
	page.render(<Root />);
	return page;
}

beforeEach(() => {
	page = undefined;
});

afterEach(async () => {
	if (page !== undefined) {
		// The kit keeps one element for its popups, and jsdom keeps a closed window's elements connected.
		for (const root of document.querySelectorAll('body > [data-ui="subscriptions"]')) root.remove();
		await page.close(context);
		page = undefined;
	}
});

const row = (account: SubscriptionAccount) =>
	document.querySelector<HTMLButtonElement>(
		`[data-subscriptions-rail] [data-subscription-row="${account.providerId}"]`,
	);
const gauge = () => document.querySelector<HTMLButtonElement>("[data-coding-sidebar] [data-subscriptions-foot-gauge]");
const popover = () => document.querySelector<HTMLElement>("[data-subscriptions-popover]");

/** Stands in for the composer's model picker, whose provider the gauge follows. */
function pickCopilot(): HTMLElement {
	const composer = document.createElement("div");
	composer.setAttribute("data-focused", "");
	composer.innerHTML = `<div data-composer-root=""><span><span data-providers-name="">Claude Sonnet</span><span>(GitHub Copilot)</span></span></div>`;
	document.body.append(composer);
	return composer;
}

it("shows nothing in the sidebar while no account reports a limit", async () => {
	const activePage = await startPage([]);
	await waitFor(() => {
		assert.ok(document.querySelector("[data-subscriptions-settings]"));
		assert.equal(listCalls, 1);
	});
	assert.equal(document.querySelectorAll("[data-subscriptions-rail], [data-subscriptions-foot-gauge]").length, 0);
	assert.deepEqual(activePage.errors, []);
});

it("keeps one line for each account above the sidebar's foot and shows the rest on a press", async () => {
	const activePage = await startPage([RADIUS_ACCOUNT, COPILOT_ACCOUNT]);
	await waitFor(() => {
		assert.match(row(COPILOT_ACCOUNT)?.textContent ?? "", /GitHub Copilot30d35%/);
		assert.match(row(RADIUS_ACCOUNT)?.textContent ?? "", /Radius Credits\$84\.20/);
	});
	const fill = row(COPILOT_ACCOUNT)?.querySelector("[data-subscriptions-ring] circle:last-of-type");
	assert.equal(fill?.getAttribute("stroke-dasharray"), "35 100");
	assert.ok(
		row(RADIUS_ACCOUNT)?.querySelector("[data-subscriptions-ring]") === null,
		"a balance has no limit to fill",
	);
	const dock = document.querySelector<HTMLElement>("[data-coding-sidebar] [data-rcarmo-rail-dock]");
	assert.ok(dock?.nextElementSibling === document.querySelector("[data-coding-sidebar] [data-coding-rail-foot]"));
	assert.equal(dock?.querySelector<HTMLElement>('[data-rcarmo-rail-slot="subscriptions"]')?.style.order, "10");
	assert.ok(gauge() === null, "the lines and the gauge never show at once");

	const line = row(COPILOT_ACCOUNT);
	assert.ok(line);
	await activePage.user.click(line);
	await waitFor(() => {
		assert.match(popover()?.textContent ?? "", /35% used/);
		assert.equal(popover()?.querySelectorAll("[data-subscription-account]").length, 1);
	});
	await activePage.user.keyboard("{Escape}");
	await waitFor(() => assert.ok(popover() === null));
	assert.ok(document.activeElement === line);
	assert.deepEqual(activePage.errors, []);
});

it("marks a Claude account's credits off, and offers that for no other provider", async () => {
	const claude: SubscriptionAccount = {
		...COPILOT_ACCOUNT,
		providerId: ids.thing("claude", ModelProvider),
		thingKind: "pi.providers.anthropic" as KindName,
		accountName: "Claude two",
		provider: "anthropic",
		creditsOff: false,
	};
	const activePage = await startPage([claude, COPILOT_ACCOUNT]);
	const open = async (account: SubscriptionAccount) => {
		const line = await waitFor(() => row(account) ?? assert.fail("no line"));
		await activePage.user.click(line);
		await waitFor(() => assert.ok(popover()));
	};
	const toggle = () => popover()?.querySelector<HTMLElement>("[data-subscriptions-credits-off]");
	await open(COPILOT_ACCOUNT);
	assert.ok(!toggle());
	await activePage.user.keyboard("{Escape}");
	await waitFor(() => assert.ok(popover() === null));
	await open(claude);
	const control = await waitFor(() => toggle() ?? assert.fail("no switch"));
	await waitFor(() => assert.ok(!control.hasAttribute("disabled")));
	assert.equal(control.getAttribute("aria-checked"), "false");
	await activePage.user.click(control);
	await waitFor(() => assert.equal(toggle()?.getAttribute("aria-checked"), "true"));
	assert.deepEqual(marks, [{ providerId: claude.providerId, creditsOff: true }]);
	assert.equal(listCalls, 1, "a mark reads no usage again");
	assert.deepEqual(activePage.errors, []);
});

it("folds into a gauge that follows the chat's provider when the sidebar is folded or the lines are hidden", async () => {
	const activePage = await startPage([RADIUS_ACCOUNT, COPILOT_ACCOUNT]);
	const composer = pickCopilot();
	try {
		await waitFor(() => assert.ok(row(COPILOT_ACCOUNT)));
		const collapse = document.querySelector<HTMLElement>("[data-coding-rail-collapse]");
		assert.ok(collapse);
		await activePage.user.click(collapse);
		await waitFor(() => {
			assert.ok(row(COPILOT_ACCOUNT) === null);
			assert.equal(gauge()?.dataset.subscriptionsFootGauge, copilotId);
			assert.match(gauge()?.getAttribute("aria-label") ?? "", /GitHub Copilot, 35% used/);
		});
		await activePage.user.click(collapse);
		await waitFor(() => assert.ok(gauge() === null));

		const line = row(RADIUS_ACCOUNT);
		assert.ok(line);
		await activePage.user.click(line);
		const hide = await waitFor(() => {
			const button = popover()?.querySelector<HTMLElement>("[data-subscriptions-pop-toggle]");
			assert.ok(button);
			return button;
		});
		await activePage.user.click(hide);
		const ring = await waitFor(() => {
			assert.ok(document.querySelector("[data-subscriptions-rail]") === null);
			const button = gauge();
			assert.ok(button);
			return button;
		});
		await waitFor(() => assert.ok(popover() === null));
		await activePage.user.click(ring);
		await waitFor(() => {
			const shown = [...(popover()?.querySelectorAll<HTMLElement>("[data-subscription-account]") ?? [])];
			assert.deepEqual(
				shown.map((each) => each.dataset.subscriptionAccount),
				[copilotId, radiusId],
				"the chat's own provider comes first",
			);
		});
	} finally {
		composer.remove();
	}
	assert.deepEqual(activePage.errors, []);
});

it("stands in the phone's drawer too", async () => {
	const activePage = await startPage([COPILOT_ACCOUNT], "/", PHONE);
	const openRail = await waitFor(() => {
		const trigger = document.querySelector<HTMLElement>("[data-coding-rail-open]");
		assert.ok(trigger);
		return trigger;
	});
	await activePage.user.click(openRail);
	await waitFor(() => {
		const drawer = document.querySelector<HTMLElement>("[data-coding-drawer]");
		assert.equal(drawer?.querySelectorAll("[data-subscriptions-rail]").length, 1);
	});
	assert.deepEqual(activePage.errors, []);
});

it("links a ChatGPT sign-in to its usage page without a false error", async () => {
	const openai: SubscriptionAccount = {
		providerId: ids.thing("openai", ModelProvider),
		provider: "openai",
		accountName: "OpenAI",
		usage: null,
		error: null,
		stale: false,
	};
	const activePage = await startPage([openai]);
	const line = await waitFor(() => {
		const button = row(openai);
		assert.ok(button);
		return button;
	});
	assert.doesNotMatch(line.textContent, /Unavailable|%/);
	await activePage.user.click(line);
	await waitFor(() => assert.equal(popover()?.querySelector("a")?.href, "https://chatgpt.com/settings/usage"));
	assert.deepEqual(activePage.errors, []);
});

it("does not assign a known unmetered provider or ambiguous picker label another account's quota", () => {
	const other = { ...COPILOT_ACCOUNT, providerId: ids.thing("other", ModelProvider) };
	const accounts = [RADIUS_ACCOUNT, COPILOT_ACCOUNT, other];
	assert.equal(selectFeaturedAccount(accounts, ids.thing("unmetered", ModelProvider), "Radius Credits"), undefined);
	assert.equal(selectFeaturedAccount(accounts, undefined, "GitHub Copilot"), undefined);
	assert.equal(selectFeaturedAccount(accounts, other.providerId, "Radius Credits"), other);
});

it("matches the start-screen picker by unique account name, never a generic provider label", () => {
	const work: SubscriptionAccount = {
		...COPILOT_ACCOUNT,
		providerId: ids.thing("work", ModelProvider),
		provider: "openai-codex",
		thingKind: "pi.providers.openai-codex" as KindName,
		accountName: "Work",
	};
	assert.equal(selectFeaturedAccount([work], undefined, "OpenAI Codex"), undefined);
	assert.equal(selectFeaturedAccount([work], undefined, "Work"), work);
});

it("drops an account that stopped reporting and never shows another's limits as the chat's own", async () => {
	const activePage = await startPage([RADIUS_ACCOUNT, COPILOT_ACCOUNT]);
	await waitFor(() => assert.ok(row(COPILOT_ACCOUNT)));
	servedAccounts = [RADIUS_ACCOUNT];
	const composer = pickCopilot();
	try {
		await waitFor(() => {
			assert.ok(row(COPILOT_ACCOUNT) === null);
			assert.ok(row(RADIUS_ACCOUNT));
		});
		const collapse = document.querySelector<HTMLElement>("[data-coding-rail-collapse]");
		assert.ok(collapse);
		await activePage.user.click(collapse);
		await waitFor(() => assert.equal(gauge()?.getAttribute("aria-label"), "Subscriptions"));
	} finally {
		composer.remove();
	}
	assert.deepEqual(activePage.errors, []);
});
