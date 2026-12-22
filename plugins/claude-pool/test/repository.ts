// This plugin as a test server loads it: a copy without `node_modules`. Loaded in place, its imports of Pi Roam's
// contracts fail to build, because the Pi Roam that runs the tests is installed inside the folder.
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("..", import.meta.url));

export async function repositoryCopy(): Promise<{ readonly dir: string; remove(): Promise<void> }> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "claude-pool-plugin-")));
	const dir = join(root, "claude-pool");
	await cp(REPOSITORY, dir, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	return { dir, remove: () => rm(root, { recursive: true, force: true }) };
}
