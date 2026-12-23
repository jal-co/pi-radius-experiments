// The two ways a session leaves the list, Stash and Clean up. They are Command's (`jalco.command`): it knows a task's
// worktree and says what became of it, and puts them in the rail's menus. Two plugins share no objects, so they are
// named here; where Command isn't there, neither are they, and Pi Roam's own Archive stays in the menu.
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, type RailAction, type RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";

const NAMES: ReadonlySet<string> = new Set(["jalco.command.stash", "jalco.command.clean-up"]);
const ARCHIVE = "pi.coding.archive";

export function useEndings(): readonly RailAction[] {
	const actions = useRegistry(CodingRailActions);
	return useMemo(() => (actions ?? []).filter(({ id }) => NAMES.has(id)), [actions]);
}

/** `model` whose menus leave out Archive, once a session has the two endings instead. */
export function useOwnEndings(model: RailModel): RailModel {
	const ours = useEndings().length > 0;
	return useMemo(() => {
		if (!ours) return model;
		const { menus } = model;
		return {
			...model,
			menus: {
				...menus,
				menu: (row, levels) => {
					const menu = menus.menu(row, levels);
					return menu.kind === "ready" ? { ...menu, end: menu.end.filter(({ id }) => id !== ARCHIVE) } : menu;
				},
			},
		};
	}, [model, ours]);
}
