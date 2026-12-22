// The saved-secrets page's presentational screen and rail entry: metadata rows, removal confirmation,
// loading/empty/error states, and the coding-rail entry opening the app.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type SavedSecret, SecretsApp, SecretsBoard } from "../contract.ts";
import { SavedSecretsScreen, SecretsAppView } from "../secrets-app.tsx";
import { SecretsRailEntry } from "../secrets-rail-entry.tsx";

const NOW = Date.parse("2026-12-22T02:12:00Z");
const ROWS: readonly SavedSecret[] = [
	{
		name: "root_pw",
		scope: "conversation",
		workspace: ids.workspace("s1"),
		location: "Roam Secrets",
		lifetime: "once",
		expiresAt: null,
		createdAt: epochOf(NOW),
	},
	{
		name: "api_key",
		scope: "project",
		workspace: ids.workspace("p1"),
		location: "pi-roam-plugins",
		lifetime: "10m",
		expiresAt: epochOf(NOW + 600_000),
		createdAt: epochOf(NOW),
	},
	{
		name: "deploy_token",
		scope: "global",
		workspace: ids.workspace("pi"),
		location: "",
		lifetime: "forever",
		expiresAt: null,
		createdAt: epochOf(NOW),
	},
];

const PAGE_OPTIONS = { builtIns: ["things"] } as const;
// Radix listens through `EventTarget.prototype`, which is Node's here and refuses the page's elements.
globalThis.EventTarget = document.defaultView!.EventTarget;

let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns(PAGE_OPTIONS, context);
});
afterEach(() => page.close(context));

function screenWith(overrides: Partial<Parameters<typeof SavedSecretsScreen>[0]> = {}, removed: SavedSecret[] = []) {
	page.render(
		<SavedSecretsScreen
			actionError={undefined}
			error={undefined}
			loading={false}
			onRefresh={() => {}}
			onRemove={async (row) => {
				removed.push(row);
				return true;
			}}
			refreshing={false}
			removing={false}
			rows={ROWS}
			{...overrides}
		/>,
	);
}

it("lists saved secrets with scope, place, lifetime and expiry, and confirms removal", async () => {
	const removed: SavedSecret[] = [];
	screenWith({}, removed);
	await page.screen.findByText("root_pw");
	assert.equal(document.querySelector("[data-secrets-count]")?.getAttribute("data-secrets-count"), "3");
	const rows = [...document.querySelectorAll("[data-secret-row]")];
	assert.equal(rows.length, 3);
	assert.match(rows[0]!.textContent ?? "", /This conversation/);
	assert.match(rows[0]!.textContent ?? "", /Roam Secrets/);
	assert.ok((rows[0]!.textContent ?? "").includes("One use"));
	assert.equal(rows[0]!.querySelector("[data-secret-row-expiry]")?.getAttribute("data-secret-row-expiry"), "none");
	assert.match(rows[1]!.textContent ?? "", /This project/);
	assert.match(rows[1]!.textContent ?? "", /pi-roam-plugins/);
	assert.equal(
		rows[1]!.querySelector("[data-secret-row-expiry]")?.getAttribute("data-secret-row-expiry"),
		String(NOW + 600_000),
	);
	assert.match(rows[2]!.textContent ?? "", /Global/);
	assert.equal(rows[2]!.querySelector("[data-secret-row-location]"), null);
	assert.equal(
		rows[2]!.querySelector("[data-secret-row-lifetime]")?.getAttribute("data-secret-row-lifetime"),
		"forever",
	);

	const firstRemove = rows[0]!.querySelector<HTMLButtonElement>("[data-secret-remove]");
	assert.ok(firstRemove !== null);
	await page.user.click(firstRemove);
	await waitFor(() => assert.ok(document.querySelector("[data-secret-confirm]") !== null));
	assert.equal(removed.length, 0, "no removal before confirming");
	const cancel = document.querySelector<HTMLButtonElement>("[data-secret-remove-cancel]");
	assert.ok(cancel !== null);
	await page.user.click(cancel);
	await waitFor(() => assert.equal(document.querySelector("[data-secret-confirm]"), null));

	const removeAgain = document.querySelector<HTMLButtonElement>("[data-secret-row] [data-secret-remove]");
	assert.ok(removeAgain !== null);
	await page.user.click(removeAgain);
	await waitFor(() => assert.ok(document.querySelector("[data-secret-remove-confirm]") !== null));
	const confirm = document.querySelector<HTMLButtonElement>("[data-secret-remove-confirm]");
	assert.ok(confirm !== null);
	await page.user.click(confirm);
	await waitFor(() => assert.equal(removed.length, 1));
	assert.equal(removed[0]!.name, "root_pw");
});

it("shows loading, empty and error states with retry", async () => {
	screenWith({ rows: undefined, loading: true });
	await page.screen.findByText("Loading saved secrets…");
	assert.ok(document.querySelector("[data-secrets-loading]") !== null);

	await page.close(context);
	page = await pageStandIns(PAGE_OPTIONS, context);
	screenWith({ rows: [] });
	await page.screen.findByText("No secrets are saved.");
	assert.ok(document.querySelector("[data-secrets-empty]") !== null);

	await page.close(context);
	page = await pageStandIns(PAGE_OPTIONS, context);
	let retried = 0;
	screenWith({
		rows: undefined,
		loading: false,
		error: "boom",
		onRefresh: () => {
			retried += 1;
		},
	});
	await page.screen.findByText("boom");
	const retry = document.querySelector<HTMLButtonElement>("[data-secrets-retry]");
	assert.ok(retry !== null);
	await page.user.click(retry);
	await waitFor(() => assert.equal(retried, 1));
});

it("opens the saved-secrets app from the coding rail entry", async () => {
	page.render(<SecretsRailEntry root={ids.workspace("pi")} />);
	const entry = await page.screen.findByRole("button", { name: "Saved secrets" });
	await page.user.click(entry);
	await waitFor(() => assert.ok(page.log.moves.some((move) => move.to.includes(`app=${SecretsApp}`))));
});

it("loads saved secrets once, without reloading when the pending state settles", async () => {
	let listCalls = 0;
	const board: StandIn = {
		serve: (host) => {
			host.serve(
				SecretsBoard,
				() => ({
					list: async () => {
						listCalls += 1;
						return [...ROWS];
					},
					remove: async () => true,
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	await page.close(context);
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: true },
			serve: [board],
		},
		context,
	);
	page.render(<SecretsAppView {...({} as AppProps)} />);
	await page.screen.findByText("root_pw");
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(listCalls, 1);
	assert.deepEqual(page.warnings, []);
});
