// The model and its thinking level, wherever Pi Roam asks for them (`ModelPicker`): in the composer's row, in a form and
// as Settings rows. The models are searched and grouped by provider, each beside its maker's logo.
import { announce } from "@earendil-works/elanor-react";
import { map, num } from "@earendil-works/pi-roam/v1";
import { type ModelChoice, THINKING_LEVELS } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { AddThing, plugin, slotOf, useHost, ValueRow } from "@earendil-works/pi-roam/v1/web";
import type { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComponentProps, type ReactNode, type Ref, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
	Button,
	ChevronDownIcon,
	cn,
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	Popover,
	PopoverContent,
	PopoverTrigger,
	Skeleton,
	TriangleAlertIcon,
} from "./kit/kit.js";
import { MakerLogo, shortName } from "./maker-logo.tsx";
import { groupsOf, type Listed, searched, withRelay } from "./model-list.ts";
import { pierrePlugin } from "./plugin.ts";

type Props = ComponentProps<typeof ModelPicker>;
type Level = ModelChoice["thinking"];
type Variant = NonNullable<Props["variant"]>;

const FIRST_LEVEL: Level = "medium";
const LEVEL_WORDS: Record<Level, string> = { off: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };

/** When a model of each provider was last picked on this device. */
const UsedProviders = plugin(pierrePlugin.name).pageSlot("used-providers", { initial: {}, stored: { version: 1, schema: map(num()) } });

const touched = () => matchMedia("(pointer: coarse)").matches;

export function PierreModelPicker({ models, value, onChange, onNone, returnFocus, variant = "field", addProvidersAt, ref }: Props) {
	if (models === undefined) return variant === "ghost" ? <Shell><Skeleton className="h-4 w-28" data-providers-picker="loading" /></Shell> : <Shell><Skeleton className="h-8 w-48" /></Shell>;
	const offered = offeredBy(models, value);
	const any = models.some((row) => row.models.length > 0);
	if (!any && onChange === undefined && value === null) return variant === "ghost" ? null : <Shell><p className="text-sm text-muted-foreground">No model providers yet.</p></Shell>;
	const level = value !== null && (offered === undefined || offered.model.reasoning) ? value : undefined;
	const named = <ModelName offered={offered} value={value} variant={variant} />;
	if (onChange === undefined) {
		if (variant === "rows")
			return (
				<>
					<ValueRow label="Model" value={<Shell>{named}</Shell>} />
					{level ? <ValueRow label="Thinking" value={LEVEL_WORDS[level.thinking]} /> : null}
				</>
			);
		return (
			<Shell>
				<span className="inline-flex min-w-0 items-center gap-3 px-2 font-sans text-sm text-muted-foreground" data-providers-picker="read">
					{named}
					{level ? <Level level={level.thinking} /> : null}
				</span>
			</Shell>
		);
	}
	const pickModel = (
		<Models addProvidersAt={addProvidersAt} handle={ref} models={models} onChange={onChange} onNone={onNone} returnFocus={returnFocus} value={value} variant={variant}>
			{named}
		</Models>
	);
	const pickLevel = level ? <Levels onChange={onChange} returnFocus={returnFocus} value={level} variant={variant} /> : null;
	if (variant === "rows")
		return (
			<>
				<ValueRow control={<Shell>{pickModel}</Shell>} label="Model" />
				{pickLevel ? <ValueRow control={<Shell>{pickLevel}</Shell>} label="Thinking" /> : null}
			</>
		);
	return (
		<Shell>
			{variant === "field" ? (
				<fieldset aria-label="Model" className="flex min-w-0 flex-wrap items-center gap-2" data-providers-picker="pick">
					{pickModel}
					{pickLevel}
				</fieldset>
			) : (
				<span className="inline-flex min-w-0 items-center gap-0.5 align-middle">
					{pickModel}
					{pickLevel}
				</span>
			)}
		</Shell>
	);
}

/** The kit's styles reach what is in here. */
function Shell({ children }: { readonly children: ReactNode }) {
	return <span className="contents" data-ui="pierre">{children}</span>;
}

type Offered = { readonly providerName: string; readonly providerType: string; readonly model: ProviderRows["models"][number] };

function offeredBy(models: readonly ProviderRows[], value: ModelChoice | null): Offered | undefined {
	const row = models.find((each) => each.provider === value?.provider);
	const model = row?.models.find((each) => each.model === value?.model);
	return row === undefined || model === undefined ? undefined : { providerName: row.name, providerType: row.providerName, model };
}

function ModelName({ value, offered, variant }: { readonly value: ModelChoice | null; readonly offered: Offered | undefined; readonly variant: Variant }) {
	if (value === null) return <span className="truncate">Choose a model</span>;
	if (offered === undefined)
		return (
			<>
				{variant === "ghost" ? null : <TriangleAlertIcon className="text-warning" />}
				<span className="truncate" data-providers-gone="">{value.model}</span>
				{variant === "ghost" ? null : <span className="text-muted-foreground">Not available</span>}
			</>
		);
	return (
		<>
			<MakerLogo className="size-4 shrink-0" model={offered.model.name} provider={offered.providerName} providerType={offered.providerType} />
			<span className="truncate" data-providers-name="">{shortName(offered.model.name)}</span>
		</>
	);
}

/** A picker's button: quiet in the composer's row and in Settings, outlined in a form. */
const look = (variant: Variant) =>
	({
		size: variant === "field" ? "default" : "sm",
		variant: variant === "field" ? "outline" : "ghost",
		className: cn(
			"min-w-0 shrink font-sans font-normal text-foreground",
			// Its place in the composer's row is a line high: a finger's reach comes from `after`.
			variant === "ghost" && "relative h-7 min-h-7! rounded-full px-2.5 after:absolute after:-inset-y-2 after:inset-x-0",
		),
	}) as const;

function Models({
	models,
	value,
	variant,
	onChange,
	onNone,
	returnFocus,
	addProvidersAt,
	handle,
	children,
}: {
	readonly models: readonly ProviderRows[];
	readonly value: ModelChoice | null;
	readonly variant: Variant;
	readonly onChange: (choice: ModelChoice) => void;
	readonly onNone: Props["onNone"];
	readonly returnFocus: (() => void) | undefined;
	readonly addProvidersAt: Props["addProvidersAt"];
	readonly handle: Ref<{ readonly open: () => void }> | undefined;
	readonly children: ReactNode;
}) {
	const used = slotOf(useHost(), UsedProviders);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [adding, setAdding] = useState(false);
	// As the list opened: a pick doesn't reorder it under the pointer.
	const [seen, setSeen] = useState(() => used.read());
	const current = value === null ? undefined : `${value.provider}\n${value.model}`;
	const [at, setAt] = useState(current ?? "");
	const trigger = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const closing = useFocusBack(returnFocus);
	const change = (next: boolean) => {
		if (next) {
			setQuery("");
			setSeen(used.read());
			setAt(current ?? "");
		}
		setOpen(next);
	};
	useImperativeHandle(handle, () => ({ open: () => change(true) }));
	const groups = useMemo(() => groupsOf(withRelay(models, value?.provider), value?.provider, seen), [models, value?.provider, seen]);
	const found = useMemo(() => (query.trim() === "" ? undefined : searched(groups, query)), [groups, query]);
	const pick = ({ key, provider, model }: Listed) => {
		if (key !== current) {
			onChange({ provider, model: model.model, thinking: value?.thinking ?? FIRST_LEVEL });
			if (trigger.current) announce(`Model: ${model.name}`, trigger.current);
		}
		used.set((before) => ({ ...before, [provider]: Date.now() }));
		setOpen(false);
	};
	const name = value === null ? "Choose a model" : `Model: ${offeredBy(models, value)?.model.name ?? value.model}`;
	return (
		<Popover onOpenChange={change} open={open}>
			<PopoverTrigger asChild>
				<Button aria-label={name} data-providers-model-trigger="" data-providers-picker="pick" ref={trigger} title={variant === "ghost" ? name : undefined} {...look(variant)}>
					{children}
					<ChevronDownIcon className="size-3.5 text-muted-foreground" data-icon="inline-end" />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align={variant === "rows" ? "end" : "start"}
				aria-label="Choose a model"
				className="w-80 max-w-[calc(100vw-1.5rem)] gap-0 p-0 font-sans"
				collisionPadding={12}
				data-providers-models=""
				onOpenAutoFocus={(event: Event) => {
					// The model in use, in the middle of the list (cmdk scrolls it just into view).
					const picked = list.current?.querySelector<HTMLElement>("[data-checked=true]");
					if (list.current && picked) list.current.scrollTop += picked.getBoundingClientRect().top - list.current.getBoundingClientRect().top - (list.current.clientHeight - picked.offsetHeight) / 2;
					// A finger's keyboard stays down until the search is tapped.
					if (!touched()) return;
					event.preventDefault();
					(event.currentTarget as HTMLElement).focus();
				}}
				side={variant === "ghost" ? "top" : "bottom"}
				{...closing}
			>
				{groups.length === 0 ? (
					<div className="flex flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground" data-providers-no-models="">
						No models here yet.
						{addProvidersAt === undefined ? null : (
							<Button
								data-providers-add-provider=""
								onClick={() => {
									setOpen(false);
									setAdding(true);
								}}
								size="sm"
								variant="outline"
							>
								Add a model provider
							</Button>
						)}
					</div>
				) : (
					<Command className="bg-transparent" onValueChange={setAt} shouldFilter={false} value={at}>
						<CommandInput
							data-providers-search=""
							onValueChange={(next: string) => {
								setQuery(next);
								const [first] = next.trim() === "" ? [] : searched(groups, next);
								setAt(first?.key ?? current ?? "");
								list.current?.scrollTo({ top: 0 });
							}}
							placeholder="Search models"
							value={query}
						/>
						<CommandList className="max-h-[min(22rem,var(--radix-popover-content-available-height,30rem)-4rem)] pt-1" ref={list}>
							<CommandEmpty>No models match “{query}”.</CommandEmpty>
							{onNone === undefined || found ? null : (
								<CommandGroup>
									<CommandItem
										data-checked={value === null}
										data-providers-no-model=""
										onSelect={() => {
											if (value !== null) onNone();
											setOpen(false);
										}}
										value="none"
									>
										No model
									</CommandItem>
								</CommandGroup>
							)}
							{found ? (
								<CommandGroup>
									{found.map((each) => <ModelItem checked={each.key === current} key={each.key} listed={each} onPick={pick} provider />)}
								</CommandGroup>
							) : (
								groups.map((group) => (
									<CommandGroup heading={group.name} key={group.provider}>
										{group.models.map((each) => <ModelItem checked={each.key === current} key={each.key} listed={each} onPick={pick} />)}
									</CommandGroup>
								))
							)}
						</CommandList>
					</Command>
				)}
			</PopoverContent>
			{adding && addProvidersAt !== undefined ? <AddThing kind={ModelProvider} onAdded={() => setAdding(false)} onClose={() => setAdding(false)} workspace={addProvidersAt} /> : null}
		</Popover>
	);
}

function ModelItem({ listed, checked, provider = false, onPick }: { readonly listed: Listed; readonly checked: boolean; readonly provider?: boolean; readonly onPick: (listed: Listed) => void }) {
	return (
		<CommandItem className="pointer-coarse:min-h-11" data-checked={checked} data-providers-model={listed.model.model} onSelect={() => onPick(listed)} value={listed.key}>
			<MakerLogo className="size-4 shrink-0 opacity-85" model={listed.model.name} provider={listed.providerName} providerType={listed.providerType} spaced />
			<span className="truncate">{listed.model.name}</span>
			{provider ? <span className="shrink-0 text-xs text-muted-foreground">{listed.providerName}</span> : null}
		</CommandItem>
	);
}

function Levels({ value, variant, onChange, returnFocus }: { readonly value: ModelChoice; readonly variant: Variant; readonly onChange: (choice: ModelChoice) => void; readonly returnFocus: (() => void) | undefined }) {
	const closing = useFocusBack(returnFocus);
	const trigger = useRef<HTMLButtonElement>(null);
	const name = `Thinking: ${LEVEL_WORDS[value.thinking]}`;
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<Button aria-label={name} data-providers-picker="pick" data-providers-thinking="" ref={trigger} title={variant === "ghost" ? name : undefined} {...look(variant)}>
					<Level level={value.thinking} />
					<ChevronDownIcon className="size-3.5 text-muted-foreground" data-icon="inline-end" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align={variant === "rows" ? "end" : "start"} className="w-44 font-sans" data-providers-levels="" side={variant === "ghost" ? "top" : "bottom"} {...closing}>
				<DropdownMenuRadioGroup
					onValueChange={(next: string) => {
						const level = THINKING_LEVELS.find((each) => each === next);
						if (level === undefined || level === value.thinking) return;
						onChange({ ...value, thinking: level });
						if (trigger.current) announce(`Thinking: ${LEVEL_WORDS[level]}`, trigger.current);
					}}
					value={value.thinking}
				>
					{THINKING_LEVELS.map((level) => (
						<DropdownMenuRadioItem className="pointer-coarse:min-h-11" data-providers-level={level} key={level} value={level}>
							<Bars level={level} />
							{LEVEL_WORDS[level]}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function Level({ level }: { readonly level: Level }) {
	return (
		<>
			<Bars level={level} />
			<span className="truncate">{LEVEL_WORDS[level]}</span>
		</>
	);
}

/** Six bars, as many lit as the level: none for off. */
function Bars({ level }: { readonly level: Level }) {
	const lit = THINKING_LEVELS.indexOf(level);
	return (
		<svg aria-hidden className="h-3.5 w-[24px]! shrink-0" fill="currentColor" viewBox="0 0 24 14">
			{[4, 6, 8, 10, 12, 14].map((height, index) => (
				<rect height={height} key={height} opacity={index < lit ? 1 : 0.22} rx="0.5" width="3" x={index * 4.2} y={14 - height} />
			))}
		</svg>
	);
}

/** Where the focus goes as a list closes: to `returnFocus` (the composer's text), else to its button. A press elsewhere keeps it there. */
function useFocusBack(returnFocus: (() => void) | undefined) {
	const outside = useRef(false);
	return {
		onInteractOutside: () => {
			outside.current = true;
		},
		onCloseAutoFocus: (event: Event) => {
			const left = outside.current;
			outside.current = false;
			if (returnFocus === undefined) return;
			event.preventDefault();
			const focused = document.activeElement;
			if (!left || focused === null || focused === document.body) returnFocus();
		},
	};
}
