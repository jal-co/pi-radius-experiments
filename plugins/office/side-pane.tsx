// The Office pane: one file opened beside a chat, by an agent or from the "+" menu.
import { type Context, lastName, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type DownloadLasts, Files } from "@earendil-works/pi-roam/v1/files";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewerProps, ViewedFile, ViewerStatus } from "@earendil-works/pi-roam/v1/web/files";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ComponentType, useMemo, useState } from "react";
import {
	OFFICE_DOC_EXTENSIONS,
	OFFICE_GRID_EXTENSIONS,
	OFFICE_SHEET_EXTENSIONS,
	OFFICE_SLIDE_EXTENSIONS,
	type OfficeSpot,
	officeExtensionOf,
} from "./contract.ts";
import { OfficeDocumentViewer } from "./document-viewer.tsx";
import { Frame, Nothing } from "./frame.tsx";
import { OfficeGridViewer } from "./grid-viewer.tsx";
import { ErrorLine, Spinner } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { OfficePresentationViewer } from "./presentation-viewer.tsx";
import { OfficeSpreadsheetViewer } from "./spreadsheet-viewer.tsx";

const NOTHING_READ = [] as const;

const VIEWERS: ReadonlyMap<string, ComponentType<FileViewerProps>> = new Map([
	...OFFICE_DOC_EXTENSIONS.map((extension) => [extension, OfficeDocumentViewer] as const),
	...OFFICE_SHEET_EXTENSIONS.map((extension) => [extension, OfficeSpreadsheetViewer] as const),
	...OFFICE_SLIDE_EXTENSIONS.map((extension) => [extension, OfficePresentationViewer] as const),
	...OFFICE_GRID_EXTENSIONS.map((extension) => [extension, OfficeGridViewer] as const),
]);

export function OfficeSidePane({ session, route }: SidePartProps<OfficeSpot | undefined>) {
	const { t } = useMessages(messages);
	const spot = route.value;
	if (!spot)
		return (
			<Frame data-office-side-empty="">
				<Nothing text={t("noOpenDocument")} />
			</Frame>
		);
	return (
		<OpenedFile
			key={`${session}:${spot.machine}:${spot.path}`}
			machine={spot.machine}
			path={spot.path}
			session={session}
		/>
	);
}

function OpenedFile({
	session,
	machine,
	path,
}: {
	readonly session: SessionId;
	readonly machine: MachineId;
	readonly path: string;
}) {
	const { t } = useMessages(messages);
	const files = useHeld(Files, { workspace: session, machine }, NOTHING_READ);
	const [status, setStatus] = useState<ViewerStatus>({ kind: "loading" });
	const plain = files.kind === "ready" ? files.held.plain : undefined;
	const file = useMemo<ViewedFile | undefined>(
		() =>
			plain && {
				name: lastName(path),
				path,
				size: 0,
				text: async (ctx: Context) => {
					const read = await plain.read({ path }, ctx);
					return read.kind === "text" ? read.text : undefined;
				},
				url: async (lasts: DownloadLasts, ctx: Context) => (await plain.download({ path, lasts }, ctx)).url,
				page: async (ctx: Context) => (await plain.page({ path }, ctx)).url,
			},
		[plain, path],
	);
	const Viewer = VIEWERS.get(officeExtensionOf(path) ?? "");
	const error =
		files.kind === "failed"
			? files.error
			: files.kind === "unavailable"
				? (files.why ?? t("unavailable"))
				: Viewer === undefined
					? t("parseFailed")
					: status.kind === "failed"
						? status.text
						: undefined;
	return (
		<Frame data-office-side-file={path}>
			{error ? (
				<div className="p-3">
					<ErrorLine text={error} />
				</div>
			) : status.kind === "loading" ? (
				<div className="flex justify-center p-6 text-muted-foreground">
					<Spinner />
				</div>
			) : null}
			{file && Viewer ? <Viewer file={file} onStatus={setStatus} /> : null}
		</Frame>
	);
}
