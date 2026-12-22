// What is hidden and what is left alone. Every secret here is made up; those in a known format are put together at run
// time, so no scanner takes this file for a leak.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Hider, HidingStream, hasMarker, marker } from "../detect.ts";

const HEX = "0123456789abcdef".repeat(2);
const RANDOM = "Zq8Xw3Lm5Np7Rt2Vb9Kc4Jd6Hf1Gs0Ya";
const hide = (text: string) => new Hider().text(text, "all");

describe("hides", () => {
	const formats: Record<string, string> = {
		"API key": `sk-${RANDOM}`,
		"Anthropic key": `sk-ant-api03-${RANDOM}`,
		"GitHub token": `ghp_${RANDOM}1234`,
		"Slack token": `xoxb-${"1234567890"}-${RANDOM}`,
		"AWS access key": `AKIA${"Q7RT2VB9KC4JD6HF"}`,
		JWT: `eyJ${"hbGciOiJIUzI1NiJ9"}.eyJ${"zdWIiOiIxMjM0NTYifQ"}.${RANDOM}`,
		"Google API key": `AIza${RANDOM}abc`,
	};
	for (const [name, secret] of Object.entries(formats))
		it(`a ${name} anywhere`, () => {
			assert.equal(hide(`before ${secret} after`), `before ${marker(name)} after`);
			assert.equal(hide(`{\\"x\\":\\"${secret}\\"}`), `{\\"x\\":\\"${marker(name)}\\"}`);
		});

	it("a fine-grained GitHub token", () => {
		assert.equal(hide(`github_pat_${RANDOM}_${RANDOM}`), marker("GitHub token"));
	});

	const named: readonly (readonly [string, string, string])[] = [
		[
			"a shell export",
			`export SLACK_X_CLIENT_SECRET="${HEX}"`,
			`export SLACK_X_CLIENT_SECRET="${marker("SLACK_X_CLIENT_SECRET")}"`,
		],
		["a grep hit", `.zshrc.local:12:export X_TOKEN=${HEX}`, `.zshrc.local:12:export X_TOKEN=${marker("X_TOKEN")}`],
		["a .env line", `DB_PASSWORD=swordfish\nPORT=3000`, `DB_PASSWORD=${marker("DB_PASSWORD")}\nPORT=3000`],
		["a .env value with punctuation", "DB_PASSWORD=a,b;c&d(e", `DB_PASSWORD=${marker("DB_PASSWORD")}`],
		["a quoted value with an escaped quote", `API_KEY="ab\\"cd1234"`, `API_KEY="${marker("API_KEY")}"`],
		["a staged name", `STRIPE_SECRET_PROD=${HEX}`, `STRIPE_SECRET_PROD=${marker("STRIPE_SECRET_PROD")}`],
		["JSON", `{"clientSecret": "${HEX}", "id": 1}`, `{"clientSecret": "${marker("clientSecret")}", "id": 1}`],
		[
			"JSON in JSON",
			`"{\\"client_secret\\":\\"${HEX}\\"}"`,
			`"{\\"client_secret\\":\\"${marker("client_secret")}\\"}"`,
		],
		["env output in JSON", `"A=1\\nX_TOKEN=${HEX}\\nB=2"`, `"A=1\\nX_TOKEN=${marker("X_TOKEN")}\\nB=2"`],
		["YAML", `db:\n  password: Sup3rS3cr3t\n  port: 1`, `db:\n  password: ${marker("password")}\n  port: 1`],
		["TOML", `api_key = "${HEX}"`, `api_key = "${marker("api_key")}"`],
		["code", `const apiKey = "${HEX}";`, `const apiKey = "${marker("apiKey")}";`],
		["one word", `authtoken=${HEX}`, `authtoken=${marker("authtoken")}`],
		["a flag", `curl --token ${HEX} x`, `curl --token ${marker("token")} x`],
		["a header", `Authorization: Bearer ${RANDOM}`, `Authorization: Bearer ${marker("Authorization")}`],
		["a query", `https://x.dev/?access_token=${HEX}&a=1`, `https://x.dev/?access_token=${marker("access_token")}`],
		[
			"a URL's password",
			"postgres://app:s3cr3tpw@db.example/x",
			`postgres://app:${marker("URL password")}@db.example/x`,
		],
		["a table", `║ X_TOKEN │ ${HEX} ║`, `║ X_TOKEN │ ${marker("X_TOKEN")} ║`],
		[
			"a service's list",
			`{"name":"X_SECRET","type":"plain","value":"${HEX}"}`,
			`{"name":"X_SECRET","type":"plain","value":"${marker("X_SECRET")}"}`,
		],
	];
	for (const [what, text, expected] of named) it(what, () => assert.ok(sameHidden(hide(text), expected), hide(text)));

	it("a private key, whole, cut off, or escaped", () => {
		const line = `${RANDOM}${RANDOM}`;
		const block = (end: string) => `-----BEGIN RSA PRIVATE KEY-----\n${line}\n${line}\n${end}`;
		assert.equal(hide(`a\n${block("-----END RSA PRIVATE KEY-----")}\nb`), `a\n${marker("private key")}\nb`);
		assert.ok(!hide(block("")).includes(RANDOM));
		assert.ok(!hide(block("-----END RSA PRIVATE KEY-----").replaceAll("\n", "\\n")).includes(RANDOM));
	});

	it("a value it met by name, later without one", () => {
		const hider = new Hider();
		hider.text(`X_SECRET=${HEX}`, "all");
		assert.equal(hider.text(`got ${HEX}!`, "certain"), `got ${marker("X_SECRET")}!`);
	});

	it("a known value by the name beside it", () => {
		const hider = new Hider();
		hider.learn("OTHER_KEY", HEX);
		assert.equal(
			hider.text(`X_SECRET=${HEX} ${HEX}`, "all"),
			`X_SECRET=${marker("X_SECRET")} ${marker("OTHER_KEY")}`,
		);
	});

	it("by a key in a tool's structured answer", () => {
		const value = { rows: [{ password: "Sup3rS3cr3t" }, { name: "X_TOKEN", value: HEX }], n: 1 };
		assert.deepEqual(new Hider().json(value, "all"), {
			rows: [{ password: marker("password") }, { name: "X_TOKEN", value: marker("X_TOKEN") }],
			n: 1,
		});
	});

	it("the same text once: a second pass changes nothing", () => {
		for (const [, text] of named) assert.equal(hide(hide(text)), hide(text));
	});
});

/** A query's `&` may go with its value: hiding more of the line is fine, less isn't. */
function sameHidden(actual: string, expected: string): boolean {
	return actual === expected || (actual.startsWith(expected) && !actual.includes(HEX));
}

describe("leaves alone", () => {
	const cases: Record<string, string> = {
		"a commit SHA": "commit 3f786850e387550fdab836ed7e6dc881de23001b",
		"a short SHA": "3323844 Merge main",
		"a UUID": '{"session": "01a29f88-bdcb-7460-ad52-ba11749effa1"}',
		"a file hash": `"integrity": "sha512-${RANDOM}${RANDOM}=="`,
		"a sha256": `sha256:${HEX}${HEX}`,
		"an op reference": 'API_TOKEN="op://Vault/Item/credential"',
		"a tokenRef": '{ "tokenRef": "op://Vault/Item/credential" }',
		"a variable": 'curl -H "Authorization: Bearer $API_TOKEN" --token "$X_TOKEN"',
		"a shell default": "API_TOKEN=$" + "{API_TOKEN:-none}",
		"a command's answer": "API_TOKEN=$(op read op://a/b/c)",
		"a placeholder": "API_KEY=your-api-key\nOTHER_TOKEN=<token>\nX_SECRET=xxxxxxxx\nY_SECRET=changeme",
		"a code reference":
			"const token = process.env.API_TOKEN;\napiKey: config.apiKey2,\npassword: string;\ntoken: Uint8Array",
		"a private field": "accessToken: this.#config.token,\nconst encryptionKey = this.#encryptionKey ?? x;",
		"a variable with a digit": "const secret = e2bWebhookSecret;\nsend({ secret: e2bWebhookSecret, a })",
		"words about a variable": "lines like `API_SECRET=` are skipped, and `API_TOKEN=` too",
		"a search for a variable": "grep -E '^API_TOKEN=' .env | cut -d= -f2",
		"a local address": "postgres://app:apppw1234@localhost:5432/app redis://:pw123456@127.0.0.1:6379",
		"a shortened example": "OPENAI_API_KEY=sk-... pnpm test",
		"a call": "const token = await getToken2(session);",
		"a label": '{ password: "Password is required", token: "Token" }',
		"an error code": 'INVALID_TOKEN = "invalid_token"',
		"a design token": '{ "token": "color-text-2xl" }',
		"a page token": `{"nextPageToken": "${HEX}", "next_token": "${HEX}"}`,
		"a package's name": `"remove-tiktoken": "${HEX}"`,
		"token counts": "maxTokens: 4096, tokens: 128000, max_token=4096000",
		"a token's file": "API_TOKEN_FILE=/run/secrets/token1234",
		"the working folder": "PWD=/Users/x/dev/app1\nOLDPWD=/Users/x/dev/app2",
		"a class name": 'class="sk-loading-spinner-container-item"',
		"a URL without a password": "https://user@example.com:8080/a@b http://localhost:3000/x@y",
		"a local database": "postgres://postgres:postgres@localhost:5432/app",
		"words about a key": "The BEGIN PRIVATE KEY header, then -----BEGIN PRIVATE KEY----- and its body.",
		"a format's example": `ghp_${"x".repeat(36)}`,
	};
	for (const [what, text] of Object.entries(cases)) it(what, () => assert.equal(hide(text), text));

	it("a made-up password an agent writes", () => {
		const text = 'login({ password: "test1234!" })';
		assert.equal(new Hider().text(text, "certain"), text);
	});

	it("a common word that is someone's password, elsewhere", () => {
		const hider = new Hider();
		hider.text("DB_PASSWORD=postgres", "all");
		assert.equal(hider.text("start postgres", "all"), "start postgres");
	});
});

describe("in pieces", () => {
	const line = `${RANDOM}${RANDOM}`;
	const text =
		`start\nX_TOKEN=${HEX}\n-----BEGIN PRIVATE KEY-----\n${line}\n${line}\n-----END PRIVATE KEY-----\n` +
		`{\n  "name": "Y_SECRET",\n  "value": "${line}"\n}\nend`;
	it("hides a secret split anywhere, and loses nothing else", () => {
		for (let size = 1; size < 90; size++) {
			const stream = new HidingStream(new Hider());
			let out = "";
			for (let at = 0; at < text.length; at += size) {
				out += stream.push(text.slice(at, at + size));
				assert.ok(!out.includes(HEX.slice(0, 8)) && !out.includes(RANDOM.slice(0, 8)), `pieces of ${size}`);
			}
			assert.equal(out + stream.end(), hide(text), `pieces of ${size}`);
		}
	});
});

it("finds a marker anywhere in a call's arguments", () => {
	assert.ok(hasMarker({ edits: [{ newText: `A=${marker("X_TOKEN")}` }] }));
	assert.ok(!hasMarker({ content: "shown as [hidden: <name>]" }));
});

it("takes linear time on long lines", () => {
	const began = performance.now();
	for (const piece of ["token", "a-", "password: ", '{"name":"x",', "eyJ", "-----BEGIN PRIVATE KEY-----\n"])
		hide(piece.repeat(20_000));
	assert.ok(performance.now() - began < 3000);
});
