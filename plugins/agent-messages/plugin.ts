// The maker of the plugin's names. It imports nothing of the plugin's, so every file imports it without a cycle.
import { plugin } from "@earendil-works/pi-roam/v1";

export const agentMessagesPlugin = plugin("jalco.agent-messages");
