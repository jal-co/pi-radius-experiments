// A selection's chip: its first words between quotes, the rest in its tooltip.
import { Chip } from "@earendil-works/elanor-react";
import type { FacetSelf } from "@earendil-works/pi-roam/v1";
import { type ChipProps, mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { TextQuoteIcon } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { SelectionMention } from "./selection.ts";

const TOOLTIP = 600;

function SelectionChip({ subject, label, WithTooltip }: ChipProps<{ readonly text: string }>) {
	const { text } = subject;
	return (
		<WithTooltip
			render={<Chip.Root data-chip-kind="quote" density="compact" variant="soft" />}
			tooltip={text.length > TOOLTIP ? `${text.slice(0, TOOLTIP)}…` : text}
		>
			<Chip.Icon>
				<TextQuoteIcon />
			</Chip.Icon>
			<Chip.Label>{label}</Chip.Label>
		</WithTooltip>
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
