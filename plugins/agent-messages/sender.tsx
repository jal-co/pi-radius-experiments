// Pi's own sender line, for everyone whose message this plugin leaves alone. A replaced component gets no built-in to
// hand on to, so this draws what Pi Roam's `message-sender.tsx` draws, with the same parts.
import { Message } from "@earendil-works/elanor-react";
import { ShapesIcon, SmartToyIcon } from "@earendil-works/pi-roam/v1/web";
import { type SenderLineProps, useOpenConversation } from "@earendil-works/pi-roam/v1/web/transcript";

export function PiSender({ sender }: SenderLineProps) {
	const open = useOpenConversation();
	switch (sender.kind) {
		case "person":
			return <Message.Sender data-transcript-sender="person">{sender.name ?? "Someone"}</Message.Sender>;
		case "plugin":
			return <Message.Sender data-transcript-sender="plugin"><ShapesIcon aria-hidden />{sender.name}</Message.Sender>;
		case "agent":
			return (
				<Message.Sender data-transcript-sender="agent">
					<SmartToyIcon aria-label={sender.title === undefined ? undefined : "Agent"} />
					{sender.title ?? "Agent"}
				</Message.Sender>
			);
		case "subagent": {
			const words = sender.outcome === "failed" || sender.outcome === "stopped" ? `${sender.name}, ${sender.outcome}` : sender.name;
			const name = <><SmartToyIcon aria-label="Agent" />{words}</>;
			return (
				<Message.Sender data-transcript-sender="subagent">
					{open === undefined ? name : (
						<button aria-label={`Open ${words}`} data-agent-sender-open="" data-transcript-sender-open={sender.conversation} onClick={() => open(sender.conversation)} type="button">{name}</button>
					)}
				</Message.Sender>
			);
		}
	}
}
