import type { ConversationInfo } from "@earendil-works/pi-roam/v1/sessions";

const MINUTE = 60_000;

export function greeting(name: string | undefined, hour: number): string {
	const hello = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
	const first = name?.trim().split(/\s+/)[0];
	return first ? `${hello}, ${first}` : hello;
}

export function summary(waiting: number, working: number): string {
	const waits =
		waiting === 0
			? "Nothing waits for you."
			: waiting === 1
				? "One thing waits for you."
				: `${waiting} things wait for you.`;
	const works =
		working === 0
			? "No session is working."
			: working === 1
				? "One session is working."
				: `${working} sessions are working.`;
	return `${waits} ${works}`;
}

/** How long `ms` is, in its two largest units. */
export function length(ms: number): string {
	const minutes = Math.max(1, Math.round(ms / MINUTE));
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
	return hours % 24 === 0 ? `${hours / 24}d` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** What a working conversation does now. */
export function doing(run: ConversationInfo["run"] | undefined): string {
	const step = run?.kind === "busy" ? run.work?.step : undefined;
	if (step?.kind === "thinking") return "Thinking";
	if (step?.kind === "compacting") return "Summarizing the chat";
	const [tool] = step?.kind === "tools" ? step.names : [];
	if (tool === undefined) return "Working";
	return tool === "codemode" ? "Running a script" : `Running ${tool}`;
}
