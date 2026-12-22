// Builds the kit into each plugin that uses it: `kit/kit.js` (the components with Radix in them; React stays the
// page's), `kit/kit.d.ts`, and `kit/kit.css`, holding the utilities that plugin's files use. Run it after changing a
// component or a plugin's classes: `npm run build`. Each plugin's styles reach only its own `[data-ui="<plugin>"]`: two
// sheets over the same elements would override each other's classes by load order.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const here = new URL("./", import.meta.url);
/** Each plugin by its scope's name: the folder the kit is written into. Threads is a changed copy beside this repository, left out where it is missing. */
const PLUGINS = { ask: "../plugins/ask/", command: "../plugins/command/", threads: "../../pi-roam-threads/" };
const run = (bin, ...args) => execFileSync(`node_modules/.bin/${bin}`, args, { cwd: here, stdio: ["ignore", "ignore", "inherit"] });

run("dts-bundle-generator", "--no-check", "--project", "tsconfig.json", "--external-inlines", "class-variance-authority", "-o", "node_modules/.kit.d.ts", "src/index.ts");
for (const [name, folder] of Object.entries(PLUGINS)) {
	if (!existsSync(new URL(folder, here))) continue;
	const out = new URL(`${folder}kit/`, here);
	mkdirSync(out, { recursive: true });
	await build({
		absWorkingDir: new URL(here).pathname,
		entryPoints: ["src/index.ts"],
		outfile: new URL("kit.js", out).pathname,
		bundle: true,
		format: "esm",
		target: "es2023",
		jsx: "automatic",
		minify: true,
		legalComments: "eof",
		external: ["react", "react-dom", "react/jsx-runtime"],
		define: { "process.env.NODE_ENV": '"production"', KIT_SCOPE: JSON.stringify(name) },
		logLevel: "warning",
	});
	writeFileSync(new URL("kit.d.ts", out), readFileSync(new URL("node_modules/.kit.d.ts", here)));
	const input = new URL("src/.build.css", here);
	writeFileSync(input, `@import "./theme.css";\n@source "./components";\n@source "../${folder}*.tsx";\n`);
	run("tailwindcss", "-i", "src/.build.css", "-o", new URL("kit.css", out).pathname);
	rmSync(input);
	const css = readFileSync(new URL("kit.css", out), "utf8").replace(/:root,\s*:host/g, "[data-ui]").replaceAll("[data-ui]", `[data-ui="${name}"]`);
	writeFileSync(new URL("kit.css", out), css);
}
