// Pierre Dark on the server: a head script for every page that adopts the theme's stylesheet before the first paint.
// The page's CSP (`style-src 'self'`) refuses an inline `<style>`, but not a constructed stylesheet.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { composerSheet } from "./composer.ts";
import { pierreSheet } from "./palette.ts";

/** The head script: the sheet, adopted after the document's own (so it wins over the brand's dark tokens). */
const SCRIPT = `(() => {
	try {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(${JSON.stringify(pierreSheet() + composerSheet())});
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	} catch {}
})();`;

export default defineFacet((_host, self) => {
	self.contribute(PageHeadScripts, { source: SCRIPT, when: "always" });
});
