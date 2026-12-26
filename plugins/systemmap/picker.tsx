import {
	Button,
	ChevronDownIcon,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "./kit/kit.js";

/** One choice out of a list, behind the choice made. */
export function Picker({
	label,
	options,
	value,
	disabled,
	onPick,
}: {
	readonly label: string;
	readonly options: readonly { readonly value: string; readonly label: string }[];
	readonly value: string;
	readonly disabled?: boolean;
	readonly onPick: (value: string) => void;
}) {
	const chosen = options.find((option) => option.value === value)?.label ?? "";
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={`${label}: ${chosen}`}
					className="w-full justify-between font-normal"
					disabled={disabled}
					variant="outline"
				>
					<span className="truncate">{chosen}</span>
					<ChevronDownIcon className="text-muted-foreground" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
				<DropdownMenuRadioGroup onValueChange={onPick} value={value}>
					{options.map((option) => (
						<DropdownMenuRadioItem key={option.value} value={option.value}>
							{option.label}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
