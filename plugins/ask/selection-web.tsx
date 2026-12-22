// A selection's chip: its first words between quotes, the rest in its tooltip.
import type { FacetSelf } from "@earendil-works/pi-roam/v1";
import { type ChipProps, mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { Badge, TextQuoteIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { SelectionMention } from "./selection.ts";

const TOOLTIP = 600;

function SelectionChip({ subject, label, WithTooltip }: ChipProps<{ readonly text: string }>) {
	const { text } = subject;
	return (
		<span className="contents" data-ui="ask">
			<WithTooltip
				render={<Badge className="max-w-full align-middle font-sans" data-chip-kind="quote" variant="secondary" />}
				tooltip={text.length > TOOLTIP ? `${text.slice(0, TOOLTIP)}…` : text}
			>
				<TextQuoteIcon className="shrink-0 text-muted-foreground" />
				<span className="truncate">{label}</span>
			</WithTooltip>
		</span>
	);
}

export function selectionMention(self: FacetSelf): void {
	mentionType(self, SelectionMention, {
		title: messages.message("selection"),
		icon: TextQuoteIcon,
		describe: () => messages.message("selection"),
		chip: SelectionChip,
	});
}
