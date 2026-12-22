// A label for a button that is an icon alone. All of a rail's are one group (its `TooltipProvider`): the first waits for
// a pointer that means it, the ones after it come at once.
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./kit/kit.js";

export function Tip({
	label,
	side = "top",
	children,
}: {
	readonly label: string;
	readonly side?: "top" | "right";
	readonly children: ReactNode;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side={side}>{label}</TooltipContent>
		</Tooltip>
	);
}
