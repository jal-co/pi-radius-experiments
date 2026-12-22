// The theme on the page: its fonts, a session's Share on its tab row, the model picker and the composer's buttons. Its colours and shapes are the server's head
// script (`server.ts`).
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { SessionHere } from "@earendil-works/pi-roam/v1/web/coding";
import { ComposerControls } from "./composer-controls.tsx";
import "./fonts.css";
import "./kit/kit.css";
import { PierreModelPicker } from "./model-picker.tsx";
import { pierrePlugin } from "./plugin.ts";
import { SessionShare } from "./share.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(SessionHere, SessionShare, { replaces: true }),
		componentOf(ModelPicker, PierreModelPicker, { replaces: true }),
	]);
	composerPart(self, { slot: "controls", part: pierrePlugin.id("composer-controls"), component: ComposerControls });
});
