import type { UsageDayBucket } from "./contract.ts";
import { cn } from "./kit/kit.js";
import { dayLabel } from "./numbers.ts";

export interface DayPart {
	readonly key: string;
	readonly color: string;
	/** One amount per day. */
	readonly amounts: readonly number[];
}

/** One stacked bar per day. A day answers to the pointer, the keyboard and a tap. */
export function DayChart({
	name,
	days,
	parts,
	lines,
	lineLabel,
	describe,
	day,
	lit,
	onDay,
}: {
	readonly name: string;
	readonly days: readonly UsageDayBucket[];
	readonly parts: readonly DayPart[];
	/** Where the lines across stand; the last one is the chart's top. */
	readonly lines: readonly number[];
	readonly lineLabel: (amount: number) => string;
	readonly describe: (day: number) => string;
	readonly day: number | undefined;
	/** The part to bring forward. */
	readonly lit?: string | undefined;
	readonly onDay: (day: number | undefined) => void;
}) {
	const top = lines.at(-1) ?? 1;
	const step = Math.ceil(days.length / 5);
	return (
		<div className="flex gap-2 text-xs text-muted-foreground tabular-nums" data-usage-chart={name}>
			<div aria-hidden="true" className="relative h-36 w-9 shrink-0">
				{lines.map((line) => (
					<span
						className="absolute inset-e-0 translate-y-1/2 leading-none"
						key={line}
						style={{ bottom: `${(100 * line) / top}%` }}
					>
						{lineLabel(line)}
					</span>
				))}
			</div>
			<div className="min-w-0 flex-1">
				<div className="relative h-36">
					{lines.map((line) => (
						<span
							aria-hidden="true"
							className="absolute inset-x-0 border-t"
							key={line}
							style={{ bottom: `${(100 * line) / top}%` }}
						/>
					))}
					{/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't be laid out as these bars. */}
					<div
						aria-label={name}
						className="absolute inset-0 flex"
						onPointerLeave={(event) => event.pointerType === "mouse" && onDay(undefined)}
						role="group"
					>
						{days.map((each, index) => (
							<button
								aria-label={describe(index)}
								aria-pressed={day === index}
								className="group flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
								data-usage-day={each.day}
								key={each.day}
								onBlur={() => onDay(undefined)}
								onClick={() => onDay(index)}
								onFocus={() => onDay(index)}
								onPointerEnter={(event) => event.pointerType === "mouse" && onDay(index)}
								type="button"
							>
								<span className="flex h-full w-3/5 flex-col-reverse gap-px">
									{parts.map((part) => {
										const amount = part.amounts[index] ?? 0;
										return amount > 0 ? (
											<span
												className={cn(
													"min-h-px w-full last:rounded-t-xs",
													lit !== undefined && lit !== part.key && "opacity-25",
												)}
												data-usage-part={part.key}
												key={part.key}
												style={{ background: part.color, height: `${(100 * amount) / top}%` }}
											/>
										) : null;
									})}
								</span>
							</button>
						))}
					</div>
				</div>
				<div aria-hidden="true" className="flex pt-1.5">
					{days.map((each, index) => (
						<span className="flex min-w-0 flex-1 justify-center whitespace-nowrap" key={each.day}>
							{(days.length - 1 - index) % step === 0 ? dayLabel(each.day) : null}
						</span>
					))}
				</div>
			</div>
		</div>
	);
}
