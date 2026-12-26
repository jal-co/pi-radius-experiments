import { cp } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = fileURLToPath(new URL("../", import.meta.url));

/** The plugin's folder on its own under `root`, without its linked packages. */
export async function stagePlugin(root: string, slug: string): Promise<string> {
	const folder = join(root, slug);
	await cp(plugin, folder, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	return folder;
}
