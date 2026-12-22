// The roam-secrets plugin on the server: the secret kind (its vault values follow its things), the request type the
// agents' `request` tool raises, the page's submit endpoint and the session worker's secret use endpoint. The secret
// value goes only from the page to `SecretAccess.stage` and is put in Pi's vault there; the request's answer and the
// request's settlement carry metadata only.

import {
	type Admission,
	type AdmitSelf,
	allow,
	checkValue,
	constant,
	defineFacet,
	deny,
	invalid,
	type PiRoamPrincipal,
	Request,
	type SessionId,
	type Watchable,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { serveAccess } from "./access.ts";
import { SecretAnswer, SecretAsk, SecretKind, SecretName, SecretsBoard, SecretUse } from "./contract.ts";
import { messages } from "./messages.ts";
import { SecretAccess } from "./own.server.ts";

/** Any person; agents and workers are denied. */
const PERSON: Admission<Record<never, never>> = allow({});
const NOT_PERSON = deny("roam-secrets: only a person enters secrets here", messages.message("notPerson"));

function admitPerson(_params: object, principal: PiRoamPrincipal, _self: AdmitSelf): Watchable<Admission<object>> {
	return constant(principal.kind === "person" ? PERSON : NOT_PERSON);
}

/** A session's own worker; anybody else is denied. */
const WORKER: Admission<Record<never, never>> = allow({});
const NOT_WORKER = deny("roam-secrets: only this session's worker reads its secrets", messages.message("notWorker"));

function admitWorker(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	_self: AdmitSelf,
): Watchable<Admission<object>> {
	return constant(principal.kind === "worker" && principal.session === session ? WORKER : NOT_WORKER);
}

export default defineFacet((host, self) => {
	serveRequestTypes(self, [SecretAsk]);
	thingServer(host, SecretKind, {
		implement: () => ({}),
		deleted: async (thing, ctx) => {
			await (await ctx.get(SecretAccess, {})).forgetThing({ thing }, ctx);
		},
	});
	serveAccess(host);

	host.serve(
		SecretAnswer,
		(_params, principal, _admitted, self) => {
			const access = self.get(SecretAccess, {});
			const { person } = principal as Extract<PiRoamPrincipal, { kind: "person" }>;
			return {
				submit: async ({ request, value, scope, lifetime }, ctx) => {
					const requestRef = await ctx.get(Request, { request });
					try {
						const viewer = withTicks(requestRef, "view");
						const responder = withTicks(requestRef, "respond");
						if (viewer === undefined || responder === undefined) {
							throw invalid("args", "roam-secrets: you may not answer this request", {
								message: messages.message("notEligible"),
							});
						}
						const view = await viewer.read({}, ctx);
						if (view === null || view.type !== SecretAsk.name || view.available !== true) {
							throw invalid("args", "roam-secrets: no such secret request", {
								message: messages.message("badRequest"),
							});
						}
						if (view.outcome !== null) {
							throw invalid("args", "roam-secrets: the request is no longer open", {
								message: messages.message("notOpen"),
							});
						}
						if (!view.canAnswer) {
							throw invalid("args", "roam-secrets: you may not answer this request", {
								message: messages.message("notEligible"),
							});
						}
						const input = view.input as { readonly name?: unknown } | null;
						const name = input?.name;
						if (typeof name !== "string" || checkValue(SecretName, name) !== undefined) {
							throw invalid("args", "roam-secrets: malformed secret request", {
								message: messages.message("badRequest"),
							});
						}
						const staged = await access.stage(
							{ session: view.workspace, name, person, value, scope, lifetime },
							ctx,
						);
						let committed = false;
						try {
							const outcome = await responder.answer(
								{
									answer: {
										scope: staged.scope,
										lifetime: staged.lifetime,
										expiresAt: staged.expiresAt,
									},
								},
								ctx,
							);
							if (outcome === null || outcome.kind !== "resolved") {
								throw invalid("args", "roam-secrets: the request is no longer open", {
									message: messages.message("notOpen"),
								});
							}
							await access.commit({ pending: staged.pending }, ctx);
							committed = true;
							return null;
						} finally {
							if (!committed) await access.cancel({ pending: staged.pending }, ctx).catch(() => {});
						}
					} finally {
						requestRef.release();
					}
				},
			};
		},
		{ admit: admitPerson, untraced: true },
	);

	host.serve(
		SecretsBoard,
		(_params, _principal, _admitted, self) => {
			const access = self.get(SecretAccess, {});
			return {
				list: (_args, ctx) => access.saved({}, ctx),
				remove: (args, ctx) => access.removeSaved(args, ctx),
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		SecretUse,
		({ session }, _principal, _admitted, self) => {
			const access = self.get(SecretAccess, {});
			return {
				use: ({ name }, ctx) => access.use({ session, name }, ctx),
				list: (_args, ctx) => access.list({ session }, ctx),
				forget: ({ name, scope }, ctx) => access.forget({ session, name, scope }, ctx),
			};
		},
		{ admit: admitWorker, untraced: true },
	);
});
