// A stand-in for the Mac app: it writes each line it reads into `lines`, and clicks any alert whose words say CLICK.
import { chmod, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function fakeHelper(folder: string): Promise<void> {
	const program = join(folder, "helper");
	const code = `const { appendFileSync } = require("node:fs");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
	appendFileSync(${JSON.stringify(join(folder, "lines"))}, line + "\\n");
	const { show } = JSON.parse(line);
	if (show?.body.includes("CLICK")) console.log(JSON.stringify({ clicked: show.session }));
});
`;
	await writeFile(`${program}.cjs`, code);
	await writeFile(program, `#!/bin/sh\nexec "${process.execPath}" "${program}.cjs"\n`);
	await chmod(program, 0o755);
	process.env.JALCO_ALERTS_HELPER = program;
}
