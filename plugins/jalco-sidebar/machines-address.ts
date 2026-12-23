// Where another Pi's session opens.
import type { Machine } from "./machines-contract.ts";

const APP = "com.earendil.pi-roam";
/** A Pi's page at Radius: `/pi/<organization>/<the Pi's id>`. */
const AT_RADIUS = /\/pi\/[\w-]+\/([\w-]+)$/;

/** `undefined`: that Pi has no address. In the desktop app, a Pi at Radius opens in the app itself. */
export function addressOf({ address, root }: Pick<Machine, "address" | "root">, session: string, inApp: boolean): string | undefined {
	if (address === null) return undefined;
	const base = address.replace(/\/$/, "");
	const page = `/w/${root}/${session}?app=pi.coding.app`;
	const id = AT_RADIUS.exec(base)?.[1];
	return inApp && id !== undefined ? `${APP}://open/${id}${page}` : `${base}${page}`;
}
