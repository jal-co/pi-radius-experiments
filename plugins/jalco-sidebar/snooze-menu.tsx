// The snooze times under a row's clock button, the longer lists as submenus.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	Button,
	ClockIcon,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuPortal,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "./kit/kit.js";
import { messages } from "./messages.ts";
import type { Time } from "./presets.ts";
import { type Choice, useSnoozeChoices } from "./snooze-choices.ts";
import { Tip } from "./tip.tsx";

type Choose = { readonly choose: (time: Time) => void };

export function SnoozeMenu({
	name,
	busy,
	choose,
	custom,
}: Choose & {
	readonly name: string;
	readonly busy: boolean;
	/** Asks for a time of the person's own. */
	readonly custom: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<DropdownMenu modal={false}>
			<Tip label={t("snoozeIt")}>
				<DropdownMenuTrigger asChild>
					<Button aria-label={t("snoozeNow", name)} disabled={busy} size="icon-xs" variant="ghost">
						<ClockIcon />
					</Button>
				</DropdownMenuTrigger>
			</Tip>
			<DropdownMenuContent align="end" className="w-56" data-threads-presets="">
				<TopChoices choose={choose} custom={custom} />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** Mounted with the menu, so its times are as of its opening. */
function TopChoices({ choose, custom }: Choose & { readonly custom: () => void }) {
	const { t } = useMessages(messages);
	const { quick, drill } = useSnoozeChoices();
	return (
		<>
			<Choices choices={quick} choose={choose} />
			<DropdownMenuSeparator />
			<Choices choices={drill} choose={choose} />
			<DropdownMenuSeparator />
			<DropdownMenuItem onSelect={custom}>{t("custom")}</DropdownMenuItem>
		</>
	);
}

function Choices({ choices, choose }: Choose & { readonly choices: readonly Choice[] }) {
	return choices.map((choice) =>
		"choices" in choice ? (
			<DropdownMenuSub key={choice.label}>
				<DropdownMenuSubTrigger>{choice.label}</DropdownMenuSubTrigger>
				<DropdownMenuPortal>
					<DropdownMenuSubContent className="max-h-80 overflow-y-auto" data-threads-submenu={choice.label}>
						<Choices choices={choice.choices} choose={choose} />
					</DropdownMenuSubContent>
				</DropdownMenuPortal>
			</DropdownMenuSub>
		) : (
			<DropdownMenuItem key={choice.label} onSelect={() => choose(choice.time)}>
				{choice.label}
				{choice.detail === undefined ? null : (
					<DropdownMenuShortcut className="tracking-normal">{choice.detail}</DropdownMenuShortcut>
				)}
			</DropdownMenuItem>
		),
	);
}
