import { thingMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type EntryRendererProps, MessageMention } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { MapKind, messages } from "./contract.ts";
import "./kit/kit.css";
import type { MapSendData } from "./send.contract.ts";

const mapMention = thingMentionType(MapKind).name;

/** The transcript supplies the author and bubble, including while a follow-up is queued. */
export function MapSendBody({ entry, session }: EntryRendererProps<MapSendData>) {
	const { t } = useMessages(messages);
	const { map, name, revision, focus, point, highlights, note } = entry.data;
	const subject = useMemo(() => ({ workspace: session, thing: map }), [session, map]);
	const details = [t("sentRevision", revision)];
	if (focus?.node) details.push(t("sentNode", focus.node));
	if (focus?.loop) details.push(t("sentLoop", focus.loop));
	if (point) details.push(t("sentPoint", point));
	if (highlights.length) details.push(t("sentHighlights", highlights.join(", ")));
	return (
		<div data-ui="systemmap" style={{ display: "contents" }}>
			<div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
				<div>
					<MessageMention label={name} subject={subject} type={mapMention} />{" "}
					<span className="text-sm text-muted-foreground">{details.join(", ")}</span>
				</div>
				{note === null ? null : <span className="whitespace-pre-wrap">{note}</span>}
			</div>
		</div>
	);
}
