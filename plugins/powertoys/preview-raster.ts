/** What the first bytes say a still image is, whatever its name claims. Animations are left out. */
export function rasterMime(bytes: Uint8Array) {
	const header = String.fromCharCode(...bytes.subarray(0, 12));
	const mime = header.startsWith("\x89PNG\r\n\x1a\n")
		? "image/png"
		: header.startsWith("\xff\xd8\xff")
			? "image/jpeg"
			: header.startsWith("RIFF") && header.endsWith("WEBP")
				? "image/webp"
				: undefined;
	if (!mime) return;
	if (mime !== "image/jpeg") {
		const marker = mime === "image/png" ? "acTL" : "ANIM";
		for (let i = bytes.indexOf(marker.charCodeAt(0)); i !== -1; i = bytes.indexOf(marker.charCodeAt(0), i + 1)) {
			if (
				bytes[i + 1] === marker.charCodeAt(1) &&
				bytes[i + 2] === marker.charCodeAt(2) &&
				bytes[i + 3] === marker.charCodeAt(3)
			)
				return;
		}
	}
	return mime;
}
