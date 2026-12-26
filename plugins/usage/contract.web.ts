import { plugin } from "@earendil-works/pi-roam/v1/web";
import { type UsageWindowDays, UsageWindowDaysSchema } from "./contract.ts";

const usageWeb = plugin("jalco.usage");

export const UsagePane = usageWeb.sidePart<undefined>("pane");

export const UsageWindowSlot = usageWeb.pageSlot<UsageWindowDays>("window", {
	initial: 7,
	stored: { version: 1, schema: UsageWindowDaysSchema },
});
