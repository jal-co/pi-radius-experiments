// The theme on the page: its fonts, and a session's Share on its tab row. Its colours and shapes are the server's head
// script (`server.ts`).
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { SessionHere } from "@earendil-works/pi-roam/v1/web/coding";
import "./fonts.css";
import "./kit/kit.css";
import { SessionShare } from "./share.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(SessionHere, SessionShare, { replaces: true })]);
});
