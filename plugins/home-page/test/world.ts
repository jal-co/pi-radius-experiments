// A Pi with something to show, all of it made up: sessions that ask, are stuck, are ready, work, are stashed, are done.
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	MyMarks,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, type PagePerson, type TestServer, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { BoardKind } from "../../command/contract.ts";

const LONG = `Fix ${"averylongunbrokenname".repeat(5)} <b>&amp;</b> and a title that goes on well past any row`;

/** The sessions that ask and that work. */
export async function fill(server: TestServer, as: PagePerson) {
	const by = { kind: "person", person: as.person } as const;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const client = await server.client(as, context);
	const provider = (name: string, script: readonly string[]) =>
		testModelProvider(server, { workspace: pi, by: as, script, name }, context);
	const answers = await provider("Answers", ["Done."]);
	const works = await provider("Works", [callAnswer("codemode", { code: `await tools.bash({ command: "sleep 240" });` })]);
	const asks = await provider("Asks", [
		callAnswer("codemode", { code: `return await tools.jalco__ask__tools__confirm({ title: "Drop the old table?" });` }),
		"Done.",
	]);
	const make = async (name: string, model = answers, go = false) => {
		const session = await server.host.root(
			async (ctx) =>
				sessionOf(
					(
						await makeWorkspace(
							await ctx.get(Things, {}),
							SessionWorkspace,
							{ workspace: pi, name, input: { model: { provider: model, model: ids.model("faux-1"), thinking: "off" } }, by },
							ctx,
						)
					).workspace,
				),
			context,
		);
		if (go)
			await client.root(async (ctx) => {
				const conversation = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
				await withTicks(conversation, "send")!.submit({ parts: ["go"], whenBusy: "steer", requestId: uuidv7() }, ctx);
			}, context);
		return session;
	};
	const board = <T>(use: (write: any, ctx: any) => Promise<T>) =>
		client.root(async (ctx) => {
			const things = await ctx.get(ThingsList, { workspace: pi, kind: BoardKind.name, from: "" });
			const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
			return use(withTicks(await ctx.get(BoardKind.contract, { workspace: pi, thing: idOf(BoardKind, rows[0]!)! }), "write")!, ctx);
		}, context);
	const task = (session: SessionId, more: object) => board((write, ctx) => write.launched({ session, folder: "/code/shop", ...more }, ctx));

	await make("Plan the spring sale");
	await make("Compare two payment providers");
	const away = await make("Look into the slow search");
	await task(await make("Tidy the footer"), { title: "Tidy the footer", done: true, note: "Checks pass, ready to read over" });
	await task(await make(LONG), { title: "Long", blocked: true, note: "No access to the staging server ".repeat(8) });
	for (const name of ["🧾 Łódź invoices", "مرحبا بالعالم", "<b>bold</b> {{name}}", "x"])
		await task(await make(name), { title: name, done: true });
	const asked = await make("Move the orders to the new schema", asks, true);
	const working = await make("Add the checkout API", works, true);
	await task(working, { title: "Add the checkout API" });
	await client.root(async (ctx) => {
		const marks = await ctx.get(MyMarks, {});
		const row = away as string as WorkspaceId;
		for (const [mark, value] of [["filed", "snoozed"], ["filed-at", Date.now()], ["snoozed-until", Date.now() + 86_400_000]] as const)
			await marks.set({ workspace: row, row, mark: `dbachelder.threads.${mark}`, value }, ctx);
	}, context);
	return { asked, working };
}
