import { useComponent } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { FromSidebar } from "./from-sidebar.ts";
import type { Session } from "./standing.ts";

/** A line of a list that is one link, or that holds its own controls. */
export const ROW =
	"flex min-h-11 items-center gap-3 py-2 text-sm outline-none transition-[background-color] hover:bg-muted/60 focus-visible:bg-muted";

export function Heading({
	id,
	title,
	children,
}: {
	readonly id: string;
	readonly title: string;
	readonly children?: ReactNode;
}) {
	return (
		<div className="flex items-baseline justify-between gap-4 border-b pb-2.5">
			<h2 className="text-sm text-muted-foreground" id={id}>
				{title}
			</h2>
			{children}
		</div>
	);
}

/** The repository `session` works in: the task's, else the one the sidebar groups it under. */
export function Project({
	session,
	known,
	children,
}: {
	readonly session: Session;
	readonly known: string | undefined;
	readonly children: (project: string | undefined) => ReactNode;
}) {
	const Sidebar = useComponent(FromSidebar);
	if (known !== undefined || Sidebar === undefined) return children(known);
	return <Sidebar session={session.row}>{children}</Sidebar>;
}
