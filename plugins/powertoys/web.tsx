import "./kit/kit.css";
import "./powertoys.css";
import {
	BACKGROUND_CONTEXT,
	contribute,
	defineFacet,
	Pi,
	type SessionId,
	Translations,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import {
	CheckRow,
	type Command,
	command,
	DockToRightIcon,
	PageConnection,
	pageHold,
	RowList,
	useAction,
	useCommand,
	useErrorText,
	useHeld,
	useHeldEach,
	useLocate,
	useMe,
	useMessages,
	useNames,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { preferenceSection, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	type SessionPart,
	SessionParts,
	type SideCommandsProps,
	sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	FocusTitlePreference,
	HideInvitePreference,
	LocalImagesPreference,
	PaneControlsPreference,
	PowertoysTerminalUpload,
	SystemMetersPreference,
	TerminalDropPastePreference,
	TimingPanePreference,
} from "./contract.ts";
import { TimingPane, timingPaneRoute } from "./contract.web.ts";
import { PowertoysIcon } from "./icon.tsx";
import { ImagePreviews } from "./image-previews.tsx";
import { ErrorLine } from "./kit/kit.js";
import { messages } from "./messages.ts";
import { SystemMetersDockController } from "./meters-dock.tsx";
import { mountPaneControlsController } from "./pane-controls.ts";
import { powertoysPlugin } from "./plugin.ts";
import {
	mountTerminalDropPasteController,
	soleTerminalUploadMachine,
	watchTerminalUploadSessions,
} from "./terminal-upload.ts";
import { CloseTimingCommand, TimingSidePane, TimingWaterfallIcon } from "./timing-pane.tsx";
import { formatFocusDocumentTitle, readMountedSessionId, type SessionTitleFacts } from "./title.ts";

export { SystemMetersDockController, SystemMetersPopoverContent, SystemMetersRailSection } from "./meters-dock.tsx";
export { CloseTimingCommand, TimingSidePane, TimingWaterfallIcon } from "./timing-pane.tsx";

const CURRENT = ["current"] as const;
const SESSION_FIELDS = ["info", "activity"] as const;
const NO_MARKS = {} as const;
const SUBSCRIPTIONS_RAIL_PREF_KEY = "jalco.subscriptions.rail-panel";
const EMPTY_READ = [] as const;

export const OpenPowertoysCommand: Command = {
	id: powertoysPlugin.id("open-settings"),
	title: messages.message("commandOpenSettings"),
	icon: PowertoysIcon,
};

export const OpenTimingCommand: Command = {
	id: powertoysPlugin.id("open-timing"),
	title: messages.message("commandOpenTiming"),
	icon: TimingWaterfallIcon,
};

export const ShowSystemMetersCommand: Command = {
	id: powertoysPlugin.id("show-system-meters"),
	title: messages.message("commandShowSystemMeters"),
	icon: PowertoysIcon,
};

export const HideSystemMetersCommand: Command = {
	id: powertoysPlugin.id("hide-system-meters"),
	title: messages.message("commandHideSystemMeters"),
	icon: PowertoysIcon,
};

export const ShowSubscriptionsDockCommand: Command = {
	id: powertoysPlugin.id("show-subscriptions-dock"),
	title: messages.message("commandShowSubscriptionsDock"),
	icon: DockToRightIcon,
};

export const HideSubscriptionsDockCommand: Command = {
	id: powertoysPlugin.id("hide-subscriptions-dock"),
	title: messages.message("commandHideSubscriptionsDock"),
	icon: DockToRightIcon,
};

function TimingSessionCommands({
	open,
	inMenu,
}: SideCommandsProps<ConversationKey | undefined> & { readonly inMenu: boolean }) {
	useCommand(OpenTimingCommand, inMenu ? () => open(undefined) : undefined);
	return null;
}

function makeTimingSidePart(inMenu: boolean): SessionPart {
	return sidePart({
		token: TimingPane,
		title: messages.message("timingPaneTitle"),
		icon: TimingWaterfallIcon,
		component: TimingSidePane,
		route: timingPaneRoute,
		keepMounted: true,
		opens: inMenu ? "menu" : "open",
		commands: (props) => <TimingSessionCommands {...props} inMenu={inMenu} />,
	});
}

export default defineFacet((host, self) => {
	let setTimingMenuVisibility: ((inMenu: boolean) => void) | undefined;
	contribute(host, powertoysPlugin.id("session-parts"), (contribSelf) => {
		let curTiming = true;
		const partsCell = contribSelf.writable<readonly SessionPart[]>([makeTimingSidePart(true)]);
		setTimingMenuVisibility = (inMenu) => {
			if (curTiming === inMenu) return;
			curTiming = inMenu;
			partsCell.set([makeTimingSidePart(inMenu)]);
		};
		contribSelf.contribute(SessionParts, partsCell);
	});

	const PowertoysPageHold = () => <PowertoysHold onTimingMenuChange={(inMenu) => setTimingMenuVisibility?.(inMenu)} />;

	self.contribute(Translations, messages.translations);
	pageHold(self, PowertoysPageHold);
	for (const each of [
		OpenPowertoysCommand,
		OpenTimingCommand,
		CloseTimingCommand,
		ShowSystemMetersCommand,
		HideSystemMetersCommand,
		ShowSubscriptionsDockCommand,
		HideSubscriptionsDockCommand,
	]) {
		command(self, each);
	}
	preferenceSection(self, {
		name: "powertoys",
		title: messages.message("sectionTitle"),
		icon: PowertoysIcon,
		component: PowertoysPreferenceSection,
	});
});

export function PowertoysHold({ onTimingMenuChange }: { readonly onTimingMenuChange?: (inMenu: boolean) => void }) {
	const me = useMe();
	const signedIn = me?.kind === "person";
	const isOwner = me?.kind === "person" && me.owner;

	const timingPaneHold = useHeld(MyPreferences, { key: TimingPanePreference.name }, CURRENT);
	const systemMetersHold = useHeld(MyPreferences, { key: SystemMetersPreference.name }, CURRENT);
	const hideInviteHold = useHeld(MyPreferences, { key: HideInvitePreference.name }, CURRENT);
	const focusTitleHold = useHeld(MyPreferences, { key: FocusTitlePreference.name }, CURRENT);
	const subRailHold = useHeld(MyPreferences, isOwner ? { key: SUBSCRIPTIONS_RAIL_PREF_KEY } : undefined, CURRENT);
	const paneControlsHold = useHeld(MyPreferences, { key: PaneControlsPreference.name }, CURRENT);
	const termDropHold = useHeld(MyPreferences, { key: TerminalDropPastePreference.name }, CURRENT);

	const timingPaneEnabled =
		timingPaneHold.kind === "ready"
			? readPreferenceValue(TimingPanePreference, timingPaneHold.held.data.current)
			: TimingPanePreference.default;
	const systemMetersEnabled =
		systemMetersHold.kind === "ready"
			? readPreferenceValue(SystemMetersPreference, systemMetersHold.held.data.current)
			: SystemMetersPreference.default;
	const hideInviteEnabled =
		hideInviteHold.kind === "ready"
			? readPreferenceValue(HideInvitePreference, hideInviteHold.held.data.current)
			: HideInvitePreference.default;
	const focusTitleEnabled =
		focusTitleHold.kind === "ready"
			? readPreferenceValue(FocusTitlePreference, focusTitleHold.held.data.current)
			: FocusTitlePreference.default;
	const paneControlsEnabled =
		paneControlsHold.kind === "ready"
			? readPreferenceValue(PaneControlsPreference, paneControlsHold.held.data.current)
			: PaneControlsPreference.default;
	const termDropEnabled =
		termDropHold.kind === "ready"
			? readPreferenceValue(TerminalDropPastePreference, termDropHold.held.data.current)
			: TerminalDropPastePreference.default;

	const metersReady = isOwner && systemMetersHold.kind === "ready";
	const metersAction = useAction(systemMetersHold.kind === "ready" ? systemMetersHold.held : undefined);
	const setMeters = (next: boolean) =>
		metersReady
			? () => metersAction.run((ctx) => systemMetersHold.held.plain.set({ version: 1, value: next }, ctx))
			: undefined;

	const subscriptionsDeclared = isOwner && subRailHold.kind === "ready" && subRailHold.held.data.current.version === 1;
	const subscriptionsRailEnabled =
		subscriptionsDeclared && typeof subRailHold.held.data.current.value === "boolean"
			? subRailHold.held.data.current.value
			: true;
	const subAction = useAction(subRailHold.kind === "ready" ? subRailHold.held : undefined);
	const setSubscriptionsDock = (next: boolean) =>
		subscriptionsDeclared
			? () => subAction.run((ctx) => subRailHold.held.plain.set({ version: 1, value: next }, ctx))
			: undefined;

	const { t } = useMessages(messages);

	useLayoutEffect(() => {
		onTimingMenuChange?.(timingPaneEnabled);
	}, [onTimingMenuChange, timingPaneEnabled]);

	const zoomPaneLabel = t("paneZoomLabel");
	const restorePaneLabel = t("paneRestoreLabel");
	const restoreBadgeLabel = t("paneRestoreBadge");
	const splitRightLabel = t("paneSplitRightLabel");
	const splitDownLabel = t("paneSplitDownLabel");
	const moveLeftLabel = t("paneMoveLeftLabel");
	const moveRightLabel = t("paneMoveRightLabel");
	const moveUpLabel = t("paneMoveUpLabel");
	const moveDownLabel = t("paneMoveDownLabel");

	useEffect(() => {
		if (!paneControlsEnabled) return;
		return mountPaneControlsController(document.body, {
			zoomPane: zoomPaneLabel,
			restorePane: restorePaneLabel,
			restoreBadge: restoreBadgeLabel,
			splitRight: splitRightLabel,
			splitDown: splitDownLabel,
			moveLeft: moveLeftLabel,
			moveRight: moveRightLabel,
			moveUp: moveUpLabel,
			moveDown: moveDownLabel,
		});
	}, [
		paneControlsEnabled,
		zoomPaneLabel,
		restorePaneLabel,
		restoreBadgeLabel,
		splitRightLabel,
		splitDownLabel,
		moveLeftLabel,
		moveRightLabel,
		moveUpLabel,
		moveDownLabel,
	]);

	useLayoutEffect(() => {
		const root = document.documentElement;
		if (hideInviteEnabled) root.dataset.powertoysHideInvite = "";
		else delete root.dataset.powertoysHideInvite;
		return () => {
			delete root.dataset.powertoysHideInvite;
		};
	}, [hideInviteEnabled]);

	useCommand(OpenPowertoysCommand, signedIn ? () => openModalRoute(MeModalRoute, ["powertoys"]) : undefined);
	useCommand(ShowSystemMetersCommand, !systemMetersEnabled ? setMeters(true) : undefined);
	useCommand(HideSystemMetersCommand, systemMetersEnabled ? setMeters(false) : undefined);
	useCommand(ShowSubscriptionsDockCommand, !subscriptionsRailEnabled ? setSubscriptionsDock(true) : undefined);
	useCommand(HideSubscriptionsDockCommand, subscriptionsRailEnabled ? setSubscriptionsDock(false) : undefined);

	return (
		<>
			{termDropEnabled && signedIn ? <TerminalUploadController /> : null}
			{focusTitleEnabled ? <FocusTitleFollower /> : null}
			{signedIn ? <ImagePreviews /> : null}
			{isOwner && systemMetersEnabled ? <SystemMetersDockController /> : null}
		</>
	);
}

const MACHINE_ROWS = ["machines"] as const;

function TerminalUploadController() {
	const { t } = useMessages(messages);
	const errorText = useErrorText();
	const upload = useHeld(PowertoysTerminalUpload, {}, EMPTY_READ);
	const client = upload.kind === "ready" ? upload.held.plain : undefined;
	const connection = useRegistry(PageConnection);
	const [sessions, setSessions] = useState<SessionId[]>([]);
	const machines = useHeldEach(
		Machines,
		sessions.map((workspace) => ({ workspace })),
		MACHINE_ROWS,
	);
	const targets = useRef(new Map<SessionId, MachineId>());
	useLayoutEffect(() => {
		const next = new Map<SessionId, MachineId>();
		if (connection === "connected") {
			for (const [i, session] of sessions.entries()) {
				const hold = machines[i];
				const machine = hold?.kind === "ready" && soleTerminalUploadMachine(hold.held.data.machines.rows);
				if (machine) next.set(session, machine);
			}
		}
		targets.current = next;
	}, [sessions, machines, connection]);
	useEffect(() => watchTerminalUploadSessions(document.body, setSessions), []);
	const unknownTarget = t("terminalUploadUnknownTarget");
	const inactiveTarget = t("terminalUploadInactiveTarget");
	const targetChanged = t("terminalUploadTargetChanged");
	useLayoutEffect(
		() =>
			mountTerminalDropPasteController(
				document.body,
				{
					upload: (args) => {
						if (!client) throw new Error(unknownTarget);
						return client.uploadFiles(
							{ session: args.session, machine: args.machine, files: [...args.files] },
							BACKGROUND_CONTEXT,
						);
					},
				},
				{
					machineFor: (session) => (client ? targets.current.get(session) : undefined),
					unknownTarget,
					inactiveTarget,
					targetChanged,
					errorText,
				},
			),
		[client, errorText, inactiveTarget, targetChanged, unknownTarget],
	);
	return null;
}

function FocusTitleFollower() {
	const { t } = useMessages(messages);
	const originalTitle = useRef<string | null>(null);
	const [sessionId, setSessionId] = useState<string | undefined>(() => readMountedSessionId(document));
	const factsRef = useRef<SessionTitleFacts | undefined>(undefined);
	const labelsRef = useRef({
		defaultPane: t("defaultPaneTitle"),
		inbox: t("inboxScreenTitle"),
		newSession: t("newSessionScreenTitle"),
	});
	labelsRef.current = {
		defaultPane: t("defaultPaneTitle"),
		inbox: t("inboxScreenTitle"),
		newSession: t("newSessionScreenTitle"),
	};

	const syncNow = useCallback(() => {
		if (originalTitle.current === null) {
			originalTitle.current = document.title;
		}
		const foundSession = readMountedSessionId(document);
		setSessionId((prev) => (prev === foundSession ? prev : foundSession));
		const nextTitle = formatFocusDocumentTitle(document, foundSession !== undefined ? factsRef.current : undefined, {
			appTitle: originalTitle.current,
			...labelsRef.current,
		});
		if (nextTitle !== "" && document.title !== nextTitle) {
			document.title = nextTitle;
		}
	}, []);

	const handleFacts = useCallback(
		(next: SessionTitleFacts | undefined) => {
			factsRef.current = next;
			syncNow();
		},
		[syncNow],
	);

	useLayoutEffect(() => {
		syncNow();
	}, [syncNow]);

	useEffect(() => {
		const abort = new AbortController();
		const { signal } = abort;
		let queued = false;
		const schedule = () => {
			if (queued || signal.aborted) return;
			queued = true;
			queueMicrotask(() => {
				queued = false;
				if (signal.aborted) return;
				syncNow();
			});
		};

		const observer = new MutationObserver(schedule);
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true,
			attributeFilter: [
				"data-focused",
				"data-active",
				"data-coding-session",
				"data-coding-title-mark",
				"aria-selected",
			],
		});

		window.addEventListener("popstate", schedule, { signal });
		document.addEventListener("focusin", schedule, { signal });
		document.addEventListener("click", schedule, { signal });

		const nav = (window as unknown as { navigation?: EventTarget }).navigation;
		nav?.addEventListener("currententrychange", schedule, { signal });

		return () => {
			observer.disconnect();
			abort.abort();
			if (originalTitle.current !== null) {
				document.title = originalTitle.current;
			}
		};
	}, [syncNow]);

	return sessionId === undefined ? null : (
		<SessionFactsProbe key={sessionId} onFacts={handleFacts} session={sessionId as SessionId} />
	);
}

function SessionFactsProbe({
	session,
	onFacts,
}: {
	readonly session: SessionId;
	readonly onFacts: (facts: SessionTitleFacts | undefined) => void;
}) {
	const held = useWorkspace(session, SESSION_FIELDS);
	const located = useLocate({ kind: "workspace", workspace: session });
	const names = useNames();

	const name = held.kind === "ready" ? held.held.data.info.name : "";
	const status =
		held.kind === "ready"
			? markOf({
					attention: held.held.data.activity.attention,
					summary: held.held.data.activity.summary,
					marks: NO_MARKS,
				})
			: undefined;

	let place: string | undefined;
	if (located.kind === "ready") {
		const parent = located.path.at(located.placement === "workspace" ? -2 : -1);
		place = parent === undefined || parent.kind === Pi.name ? undefined : names.place(parent.kind, parent.name);
	}

	useLayoutEffect(() => {
		onFacts(name === "" ? undefined : { name, place, status });
		return () => onFacts(undefined);
	}, [name, place, status, onFacts]);

	return null;
}

function PreferenceRow({
	preference,
	label,
	description,
}: {
	readonly preference: typeof TimingPanePreference;
	readonly label: string;
	readonly description: string;
}) {
	const [enabled, setEnabled] = usePreference(preference);
	const action = useAction();
	return (
		<>
			<CheckRow
				checked={enabled}
				data={{ "data-powertoys-preference": preference.name }}
				description={description}
				disabled={action.pending}
				label={label}
				onChange={(next) => void action.run((ctx) => setEnabled(next, ctx))}
			/>
			<ErrorLine text={action.error} />
		</>
	);
}

function PowertoysPreferenceSection() {
	const { t } = useMessages(messages);
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	return (
		<div data-powertoys-settings="">
			<div data-ui="powertoys">
				<p className="px-1.5 pb-4 text-muted-foreground text-sm">{t("sectionLead")}</p>
			</div>
			<RowList>
				<PreferenceRow
					description={t("timingPaneDescription")}
					label={t("timingPaneLabel")}
					preference={TimingPanePreference}
				/>
				{owner ? (
					<PreferenceRow
						description={t("systemMetersDescription")}
						label={t("systemMetersLabel")}
						preference={SystemMetersPreference}
					/>
				) : null}
				<PreferenceRow
					description={t("paneControlsDescription")}
					label={t("paneControlsLabel")}
					preference={PaneControlsPreference}
				/>
				<PreferenceRow
					description={t("terminalDropPasteDescription")}
					label={t("terminalDropPasteLabel")}
					preference={TerminalDropPastePreference}
				/>
				<PreferenceRow
					description={t("focusTitleDescription")}
					label={t("focusTitleLabel")}
					preference={FocusTitlePreference}
				/>
				<PreferenceRow
					description={t("localImagesDescription")}
					label={t("localImagesLabel")}
					preference={LocalImagesPreference}
				/>
				<PreferenceRow
					description={t("hideInviteDescription")}
					label={t("hideInviteLabel")}
					preference={HideInvitePreference}
				/>
			</RowList>
		</div>
	);
}
