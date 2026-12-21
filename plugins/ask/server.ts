// The ask plugin on the server: its two request types and its tools kind's switches. The tools raise their requests
// from the worker, and Things wakes the parked call when one settles: nothing more here.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { ASK_SWITCHES, AskToolsKind, Confirm, Questions } from "./contract.ts";
import { askPlugin } from "./plugin.ts";

/** The tools' switches, a value per thing. */
const AskSwitches = askPlugin.thingValue(AskToolsKind, "switches", switchesValue(ASK_SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [Questions, Confirm]);
	serveToolSwitches(host, AskToolsKind, ASK_SWITCHES, AskSwitches);
});
