// The whole of one of Pi Roam's paged lists, for the server.
import type { Ctx, NativeWatchable, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";

type Of = Ctx<PiRoamPrincipal>;
type Page<Row> = { readonly rows: readonly Row[]; readonly moreAfter: boolean };

/** Every row of `list`, page after page. It is watched meanwhile, as a list keeps the pages it has only while followed. */
export async function allRows<Row>(list: NativeWatchable<Page<Row>>, more: (ctx: Of) => Promise<unknown>, ctx: Of): Promise<readonly Row[]> {
	const followed = await list.watch(ctx);
	followed.start(async () => {});
	try {
		while (followed.value.moreAfter) await more(ctx);
		return followed.value.rows;
	} finally {
		await followed.stop();
	}
}
