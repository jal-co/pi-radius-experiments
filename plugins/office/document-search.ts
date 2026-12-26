// Finds a text inside a rendered Word document, whose nodes React doesn't own.

export function highlightShadowTextNodes(root: ParentNode, rawQuery: string): number {
	for (const existing of Array.from(root.querySelectorAll("mark.docx-search-hit"))) {
		const parent = existing.parentNode;
		if (parent) {
			parent.replaceChild(document.createTextNode(existing.textContent ?? ""), existing);
			parent.normalize();
		}
	}
	const query = rawQuery.trim();
	if (!query) return 0;
	const lowerQuery = query.toLowerCase();
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const textNodes: Text[] = [];
	let current = walker.nextNode();
	while (current) {
		if (current.nodeType === Node.TEXT_NODE && (current.nodeValue ?? "").trim()) {
			textNodes.push(current as Text);
		}
		current = walker.nextNode();
	}

	let count = 0;
	for (const node of textNodes) {
		const text = node.nodeValue ?? "";
		const lower = text.toLowerCase();
		let idx = lower.indexOf(lowerQuery);
		if (idx < 0) continue;
		const frag = document.createDocumentFragment();
		let start = 0;
		while (idx >= 0) {
			if (idx > start) {
				frag.appendChild(document.createTextNode(text.slice(start, idx)));
			}
			const mark = document.createElement("mark");
			mark.className = "docx-search-hit";
			mark.textContent = text.slice(idx, idx + query.length);
			frag.appendChild(mark);
			count += 1;
			start = idx + query.length;
			idx = lower.indexOf(lowerQuery, start);
		}
		if (start < text.length) {
			frag.appendChild(document.createTextNode(text.slice(start)));
		}
		node.parentNode?.replaceChild(frag, node);
	}
	const first = root.querySelector("mark.docx-search-hit");
	if (first && "scrollIntoView" in first && typeof first.scrollIntoView === "function") {
		first.scrollIntoView({ block: "center" });
	}
	return count;
}
