// The ways into this Pi's settings, and whether everyone starts here.
import { DefaultApp, type ViewId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { OnboardingApp } from "@earendil-works/pi-roam/v1/onboarding";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	Apps,
	homePath,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useRegistry,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useId } from "react";
import { HomePageApp } from "./contract.ts";
import { ErrorLine, Switch } from "./kit/kit.js";
import { Heading, ROW } from "./rows.tsx";

const SETTINGS = { kind: "settings" } as const;

export function YourPi({ root }: { readonly root: WorkspaceId }) {
	const links = useLinks();
	const href = useLinkHref();
	const me = useMe();
	const apps = useRegistry(Apps);
	const providers = useThings(root, { kind: ModelProvider });
	const count = providers.kind === "ready" ? providers.rows.length : undefined;
	const defaults = useNewSessions(root);
	const owner = me?.kind === "person" && me.owner;
	const has = (app: ViewId) => apps?.byId.has(app) === true;
	return (
		<section aria-labelledby="home-pi">
			<Heading id="home-pi" title="Your Pi" />
			{has(HomeApp) && (
				<Way
					href={href(homePath([], HomeApp))}
					name="Models"
					value={count === undefined ? undefined : count === 1 ? "1 provider" : `${count} providers`}
				/>
			)}
			{defaults.thing && (
				<Way
					href={links.href({ kind: "thing", workspace: root, thing: defaults.thing }, SETTINGS)}
					name="New sessions"
					value={defaults.model}
				/>
			)}
			<Way href={links.href({ kind: "workspace", workspace: root }, SETTINGS)} name="Settings" />
			{owner && has(OnboardingApp) && <Way href={href(homePath(["coding"], OnboardingApp))} name="Show me around" />}
			{owner && <StartHere />}
		</section>
	);
}

function Way({ href, name, value }: { readonly href: string; readonly name: string; readonly value?: string | undefined }) {
	return (
		<a className={`${ROW} justify-between border-b`} href={href}>
			<span className="shrink-0 font-medium">{name}</span>
			{value && <span className="min-w-0 truncate text-muted-foreground">{value}</span>}
		</a>
	);
}

/** Where new sessions' defaults are set, and the model one starts with. */
function useNewSessions(root: WorkspaceId) {
	const nearest = useNearestDefaults(root);
	const offered = useSessionModels(root, "new");
	if (nearest.kind !== "ready" || offered.kind !== "ready") return { thing: undefined, model: undefined };
	const choice = nearest.defaults?.model ?? firstOffered(offered.rows);
	const models = offered.rows.find(({ provider }) => provider === choice?.provider)?.models;
	return { thing: nearest.thing, model: models?.find(({ model }) => model === choice?.model)?.name ?? choice?.model };
}

function StartHere() {
	const id = useId();
	const hold = useHeld(DefaultApp, {}, ["app"]);
	const setter = hold.kind === "ready" ? hold.held.can.set : undefined;
	const action = useAction(setter);
	if (hold.kind !== "ready" || setter === undefined) return null;
	return (
		<div className="border-b py-2.5 text-sm">
			<div className="flex min-h-6 items-center justify-between gap-3">
				<label className="flex-1 font-medium" htmlFor={id}>
					Start Pi here
				</label>
				<Switch
					aria-describedby={`${id}-about`}
					className="data-unchecked:bg-muted-foreground/50"
					checked={hold.held.data.app === HomePageApp}
					disabled={action.pending}
					id={id}
					onCheckedChange={(on: boolean) =>
						void action.run((ctx) => setter.setApp({ app: on ? HomePageApp : HomeApp }, ctx))
					}
				/>
			</div>
			<p className="mt-1 text-muted-foreground" id={`${id}-about`}>
				For everyone on this Pi. Off, it starts with Pi's own Home.
			</p>
			<ErrorLine text={action.error} />
		</div>
	);
}
