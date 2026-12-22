// The Linear key's read, with a stand-in for 1Password's `op` that signs in only with a service account's token.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readToken } from "../linear.ts";

const NAMES = ["COMMAND_OP", "REX_LINEAR_CONFIG", "OP_SERVICE_ACCOUNT_TOKEN"] as const;

it("hands op the service account's token when there is one, and no empty one otherwise", async () => {
	const folder = await mkdtemp(join(tmpdir(), "command-op-"));
	const before = NAMES.map((name) => [name, process.env[name]] as const);
	try {
		await writeFile(join(folder, "linear.json"), JSON.stringify({ tokenRef: "op://Vault/Linear/key" }));
		await writeFile(
			join(folder, "op"),
			`#!/bin/sh\necho "\${OP_SERVICE_ACCOUNT_TOKEN-unset}" > '${join(folder, "saw")}'\n[ "$OP_SERVICE_ACCOUNT_TOKEN" = service ] && echo the-key\n`,
			{ mode: 0o755 },
		);
		process.env.COMMAND_OP = join(folder, "op");
		process.env.REX_LINEAR_CONFIG = join(folder, "linear.json");
		delete process.env.OP_SERVICE_ACCOUNT_TOKEN;
		await assert.rejects(readToken(), /1Password didn't give the Linear key/);
		assert.equal((await readFile(join(folder, "saw"), "utf8")).trim(), "unset");
		process.env.OP_SERVICE_ACCOUNT_TOKEN = "service";
		assert.equal(await readToken(), "the-key");
	} finally {
		for (const [name, value] of before) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
		await rm(folder, { recursive: true, force: true });
	}
});
