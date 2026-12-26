// Server facet for `jalco.powertoys`:
// - Registers personal PowerToys preferences.
// - Serves demand-driven host/process/storage/I/O/runtime/worker/GPU telemetry (`PowertoysSystemMetrics`).
// - Serves `PowertoysTerminalUpload` for `<uploads>/<session>/` file drop & clipboard image paste,
//   enforcing Pi Roam's machine access rule (`checkMachine`).

import {
	allow,
	type Context,
	constant,
	defineFacet,
	deny,
	forbidden,
	invalid,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, callerOfPrincipal, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	MachineConnections,
	machineAnswer,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import {
	FocusTitlePreference,
	HideInvitePreference,
	LocalImagesPreference,
	messages,
	PaneControlsPreference,
	PowertoysSystemMetrics,
	PowertoysTerminalUpload,
	quoteTerminalUploadPaths,
	SystemMetersPreference,
	TerminalDropPastePreference,
	TimingPanePreference,
} from "./contract.ts";
import { SystemMetricsSampler } from "./system-metrics.ts";
import { checkUploadSession, saveTerminalUploads } from "./terminal-upload.server.ts";
import { soleTerminalUploadMachine } from "./terminal-upload.ts";

async function valueOnce<T>(member: Watchable<T>, ctx: Context): Promise<T> {
	const watched = await member.watch(ctx);
	try {
		return watched.value;
	} finally {
		await watched.stop();
	}
}

export default defineFacet((host, self) => {
	self.contribute(Preferences, [
		TimingPanePreference,
		SystemMetersPreference,
		HideInvitePreference,
		LocalImagesPreference,
		FocusTitlePreference,
		PaneControlsPreference,
		TerminalDropPastePreference,
	]);

	let sampler: SystemMetricsSampler | undefined;

	host.serve(
		PowertoysSystemMetrics,
		(_params, _principal, _admitted, objSelf) => {
			const runtime = objSelf.registry(ServerRuntime);

			return {
				read: async (_args, ctx) => {
					sampler ??= new SystemMetricsSampler({
						storagePath: () => runtime.value.dataDir,
					});
					const runner = await runtime.value.runner(ctx).catch(() => undefined);
					return sampler.read(
						runtime.value.machine.hostname,
						runner ? { states: runner.state(), pids: runner.pids() } : undefined,
					);
				},
			};
		},
		{
			admit: (params, principal, admitSelf) =>
				principal?.kind === "worker" || principal?.kind === "server"
					? constant(allow({}))
					: admitOwner(params, principal, admitSelf),
		},
	);

	host.serve(
		PowertoysTerminalUpload,
		(_params, _principal, _admitted, svcSelf) => {
			const things = svcSelf.get(Things, {});
			const keep = svcSelf.registry(MachineConnections);

			return {
				uploadFiles: async ({ session, machine, files }, callCtx) => {
					if (!callCtx.principal) throw forbidden("jalco.powertoys: authentication required");
					checkUploadSession(session);
					const caller = callerOfPrincipal(callCtx.principal);
					const machines = await callCtx.get(Machines, { workspace: session });
					try {
						const listed = await valueOnce(machines.machines, callCtx);
						if (soleTerminalUploadMachine(listed.rows) !== machine) {
							throw invalid("args", "Terminal upload needs one unambiguous machine.", {
								message: messages.message("terminalUploadUnknownTarget"),
							});
						}
					} finally {
						machines.release();
					}

					// Require `Use` tick on the machine (`Read`-only "Watching only" viewers cannot upload or type).
					const answer = await machineAnswer(things, session, machine, caller, callCtx);
					checkMachine(machine, caller, answer);

					const machineHost = await reachMachine(things, keep.value, session, machine, callCtx);
					if (!machineHost) {
						throw invalid("args", `jalco.powertoys: machine ${machine} cannot be reached.`);
					}

					const savedPaths = await saveTerminalUploads(machineHost, session, files, callCtx);

					return {
						machine,
						paths: savedPaths,
						quotedText: quoteTerminalUploadPaths(savedPaths, machineHost.platform),
					};
				},
			};
		},
		{
			admit: (_params, principal) =>
				principal !== undefined ? constant(allow({})) : constant(deny("jalco.powertoys: authentication required")),
		},
	);
});
