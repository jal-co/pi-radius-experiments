// The secret request's form on the page: a password field whose Show toggle reveals it, the scope and lifetime
// choices (default this conversation and once used), and Save calling SecretAnswer.submit with the typed value and
// choices; Decline calls the request's decline. In its compact card form the full dialog opens as it mounts.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type Static } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { SecretAnswer, type SecretAsk } from "../contract.ts";
import { SecretForm } from "../web.tsx";

const WORKSPACE = ids.workspace("w1");
const REQUEST = "req-1" as RequestFormProps<never, never>["request"];

type Props = RequestFormProps<Static<typeof SecretAsk.input>, Static<typeof SecretAsk.answer>>;

let page: PageStandIns;
let submitted: unknown[];
let declined: boolean;
let answered: unknown[];

/** The server's stand-in for `SecretAnswer`: records each submit. */
const answerStandIn: StandIn = {
	serve: (host) => {
		host.serve(
			SecretAnswer,
			(_params, _principal, _admitted) => ({
				submit: async (args: unknown) => {
					submitted.push(args);
					return null;
				},
			}),
			{ admit: () => constant(allow({})) },
		);
	},
};

function props(overrides: Partial<Props> = {}): Props {
	return {
		request: REQUEST,
		workspace: WORKSPACE,
		place: "Global",
		openSheet: () => {},
		input: { name: "root_pw", reason: "SSH login", timeoutSeconds: 300 },
		why: "SSH login",
		asker: "Agent",
		mine: null,
		progress: { answered: 0, declined: 0, of: 1 },
		compact: false,
		status: "open",
		canAnswer: true,
		pending: false,
		failed: false,
		refreshing: false,
		draft: undefined,
		setDraft: () => {},
		answer: async (value) => {
			answered.push(value);
		},
		decline: async () => {
			declined = true;
		},
		...overrides,
	};
}

beforeEach(async () => {
	submitted = [];
	answered = [];
	declined = false;
	page = await pageStandIns({ serve: [answerStandIn] }, context);
});
afterEach(() => page.close(context));

it("submits the typed value with the chosen scope and lifetime, never calling the request's own answer", async () => {
	page.render(<SecretForm {...props()} />);
	const value = (await page.screen.findByLabelText("Secret value")) as HTMLInputElement;
	assert.equal(value.type, "password");
	await page.user.type(value, "hunter2");
	await page.user.click(page.screen.getByRole("button", { name: "Show" }));
	assert.equal(value.type, "text");
	assert.equal(page.screen.getByRole("button", { name: "Hide" }) !== null, true);
	const global = document.querySelector('[data-secret-scope="global"]');
	const tenMinutes = document.querySelector('[data-secret-lifetime="10m"]');
	assert.ok(global !== null && tenMinutes !== null);
	await page.user.click(global);
	await page.user.click(tenMinutes);
	await page.user.click(page.screen.getByRole("button", { name: "Save secret" }));
	await waitFor(() => assert.equal(submitted.length, 1));
	assert.deepEqual(submitted[0], {
		request: REQUEST,
		value: "hunter2",
		scope: "global",
		lifetime: "10m",
	});
	assert.deepEqual(answered, [], "the request is settled by SecretAnswer.submit, not the form's answer");
});

it("defaults to this conversation and once used, and declines on Decline", async () => {
	page.render(<SecretForm {...props()} />);
	await page.screen.findByLabelText("Secret value");
	const checked = [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].map(
		(radio) => radio.getAttribute("data-secret-scope") ?? radio.getAttribute("data-secret-lifetime"),
	);
	assert.deepEqual(checked, ["conversation", "once"]);
	await page.user.click(page.screen.getByRole("button", { name: "Decline" }));
	await waitFor(() => assert.equal(declined, true));
});

it("opens its full dialog from the compact card", async () => {
	let opened = 0;
	page.render(
		<SecretForm
			{...props({
				compact: true,
				openSheet: () => {
					opened += 1;
				},
			})}
		/>,
	);
	await page.screen.findByRole("button", { name: "Enter secret…" });
	await waitFor(() => assert.ok(opened >= 1));
	assert.equal(page.screen.queryByLabelText("Secret value"), null, "no fields in the compact card");
});
