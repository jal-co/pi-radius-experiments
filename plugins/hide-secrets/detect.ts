// Finds secrets in text and puts a marker in their place. Pure: no Pi Roam import, so the scan script runs it too.

/** A marker as `marker()` writes it. Docs write `[hidden: <name>]`, which this doesn't match. */
const MARKER = /\[hidden: [A-Za-z0-9_][A-Za-z0-9_ .$-]{0,99}\]/;

export const marker = (name: string): string => `[hidden: ${name.slice(0, 80)}]`;

export function hasMarker(value: unknown): boolean {
	if (typeof value === "string") return MARKER.test(value);
	if (typeof value !== "object" || value === null) return false;
	return Object.values(value).some(hasMarker);
}

/**
 * `all`: also values only their name gives away (`SLACK_SECRET=<hex>`). `certain`: known formats and known values only,
 * for what an agent writes itself, where a made-up password in a test must stay.
 */
export type Mode = "all" | "certain";

const WORDS =
	"secret|token|password|passwd|passphrase|credentials?|(?:api|private|access|secret|signing|encryption|auth|role|account|license)[_-]?key|_pass|_pwd";
const STAGES =
	"(?:_(?:PROD|PRODUCTION|DEV|STAGING|STAGE|TEST|LIVE|LOCAL|OLD|NEW|BACKUP|PRIMARY|SECONDARY|\\d{1,3})){0,2}";
/** A secret's name, where its value may follow: after `=`, `:`, `=>`, a table's bar, or a flag's space. */
const NAMED = new RegExp(`(?:${WORDS})${STAGES}(?=(\\\\*["'\`]?)([ \\t]*)(=>|:=|[=:]|[│┃║|]|[ \\t]))`, "gi");
const ENDS_SECRET = new RegExp(`(?:${WORDS})${STAGES}$`, "i");
/** Tokens that are no secret: paging, cancellation, a language model's counts, design tokens. */
const HARMLESS_NAME =
	/(?:next|page|continuation|cursor|sync|cancel|cancellation|max|min|num|count|total|design|color)[_-]?token$/i;

/** A word that only ends like one (`tiktoken`); `authtoken` and its like are. */
const OTHER_WORD =
	/(?<!auth|access|refresh|bearer|session|id|api|client|bot|user|app|csrf)(?<=[a-z])(?:token|secret)$|(?<=[A-Z])(?<!AUTH|ACCESS|REFRESH|SESSION|API|CLIENT|BOT|USER|APP)(?:TOKEN|SECRET)$/;

export const secretName = (name: string): boolean =>
	ENDS_SECRET.test(name) && !HARMLESS_NAME.test(name) && !OTHER_WORD.test(name);

/** Formats that say what they are. The first group, when there is one, is kept before the marker. */
const FORMATS: readonly (readonly [string, RegExp])[] = [
	["Anthropic key", /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]{20,}/g],
	["Stripe key", /(?<![A-Za-z0-9])(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g],
	["API key", /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}/g],
	["GitHub token", /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
	["GitLab token", /(?<![A-Za-z0-9])glpat-[A-Za-z0-9_-]{20,}/g],
	["Slack token", /(?<![A-Za-z0-9])(?:xox[a-z]|xapp)-[A-Za-z0-9-]{10,}/g],
	["Slack webhook", /(https:\/\/hooks\.slack\.com\/(?:services|workflows)\/)[A-Za-z0-9/_-]{20,}/g],
	["Discord webhook", /(https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/)\d+\/[A-Za-z0-9_-]{30,}/g],
	["AWS access key", /(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/g],
	["Google API key", /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{35}/g],
	["npm token", /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{36}/g],
	["PyPI token", /(?<![A-Za-z0-9])pypi-[A-Za-z0-9_-]{50,}/g],
	["Linear key", /(?<![A-Za-z0-9])lin_(?:api|oauth|wh)_[A-Za-z0-9]{20,}/g],
	["1Password token", /(?<![A-Za-z0-9])ops_eyJ[A-Za-z0-9_=-]{40,}/g],
	["Webhook secret", /(?<![A-Za-z0-9])whsec_[A-Za-z0-9+/=]{20,}/g],
	["Hugging Face token", /(?<![A-Za-z0-9])hf_[A-Za-z0-9]{30,}/g],
	["SendGrid key", /(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{30,}/g],
	["Tailscale key", /(?<![A-Za-z0-9])tskey-[A-Za-z0-9-]{16,}/g],
	["DigitalOcean token", /(?<![A-Za-z0-9])do[opr]_v1_[a-f0-9]{60,}/g],
	["Notion token", /(?<![A-Za-z0-9])ntn_[A-Za-z0-9]{40,}/g],
	["age key", /AGE-SECRET-KEY-1[A-Z0-9]{50,}/g],
	["JWT", /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}/g],
	["Authorization", /((?:Bearer|Basic)[ \t]+)(?=[A-Za-z._~+/=-]*\d)[A-Za-z0-9._~+/=-]{16,}/g],
];

/** A private key: up to its end, or as many lines of key as there are when the end was cut off. */
const KEY_BLOCK =
	/-----BEGIN ([A-Z0-9 ]{0,30}PRIVATE KEY(?: BLOCK)?)-----(?:[^-]{40,20000}-----END \1-----|(?:(?:\\[nr]|\s)+[^\n-]{0,20}[A-Za-z0-9+/=]{16,})+)/g;
const KEY_START = /-----BEGIN [A-Z0-9 ]{0,30}PRIVATE KEY(?: BLOCK)?-----/g;

/** Not this machine's own: a local database's password is no secret, and agents need its address whole. */
const URL_PASSWORD =
	/([a-z][a-z0-9+.-]{1,20}:\/\/([^\s:/@"'`\\]{0,100}):)([^\s/@"'`\\]{1,300})(?=@(?!localhost\b|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal))/gi;

/** `{ "name": "X", ..., "value": "..." }`, as services list variables. */
const PAIR =
	/\\*"(?:name|key|variable)\\*"\s*:\s*\\*"([^"\\\n]{1,100})\\*"\s*,\s*(?:\\*"\w{1,40}\\*"\s*:\s*(?:\\*"[^"\\\n]{0,200}\\*"|[\w.]{1,40})\s*,\s*){0,4}\\*"value\\*"\s*:\s*/gi;

const PLACEHOLDER =
	/^(?:null|undefined|true|false|none|nil|string|number|boolean|changeme|change[-_]me|example|placeholder|redacted|password|secret|token|todo|your[-_ ].*|.*[-_]here|[xX*.•?-]+|(?:Big)?(?:Ui|I|U)nt\d+\w*|Float\d+\w*)$/i;

/** A reference to a secret, or a stand-in for one: agents need these as they are. */
function harmless(value: string): boolean {
	return (
		value === "" ||
		PLACEHOLDER.test(value) ||
		/^(?:\$|%\w+%$|op:\/\/|<|\{\{|\[|\(|\/|~\/|\.\.?\/|process\.env|import\.meta|os\.environ|Deno\.env)/.test(
			value,
		) ||
		/\$\{|\$\(|\{\{|redacted|\*{4}|•{3}|\.{3}|…/i.test(value) ||
		/^[\w.]+\(/.test(value) ||
		/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(value)
	);
}

/** Whether `value` is words or a dotted name (`color-text-2xl`, `config.token`), not random. */
function wordy(value: string): boolean {
	return value.split(/[-_./:@]/).every((part) => /^[A-Za-z]*$|^\d{1,4}$|^\w{1,3}$/.test(part));
}

function random(value: string, min: number): boolean {
	return value.length >= min && !/\s/.test(value) && /[\d!#$%^&+=~]/.test(value) && !wordy(value);
}

/** Whether `value` is unlike anything else, so it may be hidden wherever it stands, without its name. */
export function distinct(value: string): boolean {
	return (
		value.length >= 12 &&
		value.length <= 5000 &&
		/\d/.test(value) &&
		/[A-Za-z]/.test(value) &&
		!harmless(value) &&
		random(value, 12)
	);
}

/** Prints a shell's variables and the files that set them, for `learnFrom`. */
export const READ_SHELL =
	"env; for f in .zshrc.local .zshrc .zshenv .zprofile .bashrc.local .bashrc .bash_profile .profile .env .env.local; " +
	'do echo; cat "$HOME/$f" 2>/dev/null; done; cat "$HOME"/.config/environment.d/*.conf 2>/dev/null; true';

type Span = { readonly start: number; readonly end: number; readonly quoted: boolean };

const QUOTE = /\\*["'`]/y;
const BARE = /(?:[^\s"'`\\,;]|\\(?![nrt"'`\\]))+/y;
const BARE_ENV = /(?:[^\s"'`\\]|\\(?![nrt"'`\\]))+/y;

/** The value at `at`: inside its quotes (escaped ones too, as JSON in JSON has), or up to where a bare one ends. */
function valueAt(text: string, at: number, env: boolean): Span | undefined {
	QUOTE.lastIndex = at;
	const quote = QUOTE.exec(text)?.[0];
	if (quote === undefined) {
		const bare = env ? BARE_ENV : BARE;
		bare.lastIndex = at;
		const found = bare.exec(text)?.[0];
		return found === undefined ? undefined : { start: at, end: at + found.length, quoted: false };
	}
	const start = at + quote.length;
	let end = start;
	while (end < text.length && text[end] !== "\n" && !text.startsWith(quote, end)) {
		end += quote.length === 1 && text[end] === "\\" ? 2 : 1;
	}
	return { start, end: Math.min(end, text.length), quoted: true };
}

/** The whole name that ends at `end`. */
function nameEndingAt(text: string, end: number): { readonly name: string; readonly start: number } {
	let start = end;
	while (start > 0 && end - start < 100 && /[A-Za-z0-9_.$-]/.test(text[start - 1]!)) start--;
	// `\\nNAME` in escaped text: the n is the line's end.
	if (text[start - 1] === "\\" && /[nrt]/.test(text[start] ?? "")) start++;
	const whole = text.slice(start, end);
	return { name: whole.replace(/^-+/, "").split(".").at(-1)!, start };
}

export class Hider {
	/** Values known to be secret, with their names: in memory only, never written or logged. */
	readonly #known = new Map<string, string>();
	#pattern: RegExp | undefined;
	/** Grows with the known values: what was hidden under an older version may hold more now. */
	version = 0;

	/** Hides `value` from now on, wherever it stands, when it is unlike anything else. */
	learn(name: string, value: string): void {
		if (this.#known.has(value) || !distinct(value)) return;
		this.#known.set(value, name);
		this.#pattern = undefined;
		this.version++;
	}

	/** Learns every value a shell file or `env` output gives a secret's name. */
	learnFrom(text: string): void {
		this.text(text, "all");
	}

	/** The names of the known values that stand in `text`. */
	knownIn(text: string): Set<string> {
		return new Set([...this.#known].filter(([value]) => text.includes(value)).map(([, name]) => name));
	}

	text(text: string, mode: Mode): string {
		if (text.length < 8) return text;
		let out = text;
		if (out.includes("PRIVATE KEY")) out = out.replace(KEY_BLOCK, () => marker("private key"));
		// Before the known values: the name beside a value says more than the one it was met under first.
		if (mode === "all") out = this.#pairs(this.#named(out));
		out = this.#hideKnown(out);
		if (out.includes("://"))
			out = out.replace(URL_PASSWORD, (whole, before: string, user: string, password: string) =>
				harmless(password) || password === user ? whole : before + marker("URL password"),
			);
		for (const [name, format] of FORMATS)
			out = out.replace(format, (whole: string, first: unknown) => {
				const kept = typeof first === "string" ? first : "";
				const value = whole.slice(kept.length);
				if (wordy(value) || !/\d/.test(value) || /(.)\1{9}/.test(value)) return whole;
				return kept + marker(name);
			});
		return out;
	}

	/** `value` with every text in it hidden; a key that names a secret speaks for its text. The same object when nothing was. */
	json<T>(value: T, mode: Mode, name?: string): T {
		if (typeof value === "string") {
			if (mode === "all" && name !== undefined && secretName(name) && !harmless(value) && random(value, 8)) {
				this.learn(name, value);
				return marker(name) as T;
			}
			return this.text(value, mode) as T;
		}
		if (typeof value !== "object" || value === null) return value;
		// A picture's bytes: no text, and large.
		if ("type" in value && value.type === "image" && "data" in value) return value;
		if (Array.isArray(value)) {
			const items = value.map((item) => this.json(item, mode));
			return items.some((item, at) => item !== value[at]) ? (items as T) : value;
		}
		const record = value as Record<string, unknown>;
		const named = record.name ?? record.key;
		let changed = false;
		const next: Record<string, unknown> = {};
		for (const [key, item] of Object.entries(record)) {
			next[key] = this.json(item, mode, key === "value" && typeof named === "string" ? named : key);
			if (next[key] !== item) changed = true;
		}
		return changed ? (next as T) : value;
	}

	#hideKnown(text: string): string {
		if (this.#known.size === 0) return text;
		this.#pattern ??= new RegExp(
			[...this.#known.keys()]
				.sort((a, b) => b.length - a.length)
				.map((value) => value.replace(/[|\\{}()[\]^$+*?.-]/g, "\\$&"))
				.join("|"),
			"g",
		);
		return text.replace(this.#pattern, (value) => marker(this.#known.get(value)!));
	}

	#named(text: string): string {
		let out = "";
		let from = 0;
		NAMED.lastIndex = 0;
		for (let found = NAMED.exec(text); found !== null; found = NAMED.exec(text)) {
			const end = found.index + found[0].length;
			const [, quote = "", space = "", separator = ""] = found;
			const { name, start } = nameEndingAt(text, end);
			if (!secretName(name)) continue;
			const flag = /^[ \t]$/.test(separator);
			if (flag && !text.startsWith("--", start)) continue;
			let at = end + quote.length + space.length + separator.length;
			const tight = separator === "=" && space === "" && quote === "" && !/[ \t]/.test(text[at] ?? " ");
			while (text[at] === " " || text[at] === "\t") at++;
			// A shell's or a .env file's own form: whatever stands there is the value.
			const env =
				tight && (/^[A-Z0-9_]+$/.test(name) || /export[ \t]+$/.test(text.slice(Math.max(0, start - 10), start)));
			// `NAME=` in backticks is words about a variable, and what a shell runs in them is no value.
			if (env && text[at] === "`") continue;
			const span = valueAt(text, at, env);
			if (span === undefined || span.start < from) continue;
			const value = text.slice(span.start, span.end);
			if (
				harmless(value) ||
				!(env ? value.length >= 6 && !/^[\s"'|;)]/.test(value) : plausible(text, span, value, start))
			)
				continue;
			this.learn(name, value);
			out += text.slice(from, span.start) + marker(name);
			from = span.end;
			NAMED.lastIndex = span.end;
		}
		return from === 0 ? text : out + text.slice(from);
	}

	#pairs(text: string): string {
		let out = "";
		let from = 0;
		for (const found of text.matchAll(PAIR)) {
			const name = found[1]!;
			const span = valueAt(text, found.index + found[0].length, false);
			if (!secretName(name) || span === undefined || span.start < from) continue;
			const value = text.slice(span.start, span.end);
			if (harmless(value) || value.length < 6) continue;
			this.learn(name, value);
			out += text.slice(from, span.start) + marker(name);
			from = span.end;
		}
		return from === 0 ? text : out + text.slice(from);
	}
}

/** Whether a value outside a shell's form is a secret and not code: quoted or a line's whole value, or long and random. */
function plausible(text: string, span: Span, value: string, nameStart: number): boolean {
	if (span.quoted) return random(value, 8);
	if (!/^[A-Za-z0-9_\-+/=.~:!@#%^&*]+$/.test(value)) return false;
	const wholeLine =
		/(?:^|\n|\\n)[ \t]*(?:-[ \t]+)?$/.test(text.slice(Math.max(0, nameStart - 40), nameStart)) &&
		/^[ \t]*(?:$|\r?\n|\\n)/.test(text.slice(span.end, span.end + 20));
	if (/^[A-Za-z_$][\w$]*[!?]?\.[#A-Za-z_$]/.test(value)) return false;
	// Beside other code a bare word is a variable (`secret: e2bWebhookSecret,`), unless it is full of digits.
	const alone = wholeLine || span.end >= text.length;
	return random(value, alone ? 8 : 16) && (value.match(/\d/g)?.length ?? 0) >= (alone ? 1 : 3);
}

/** Hides secrets in text that comes in pieces: holds back what a secret split over two of them could start in. */
export class HidingStream {
	#held = "";
	readonly #hider: Hider;

	constructor(hider: Hider) {
		this.#hider = hider;
	}

	push(piece: string): string {
		this.#held += piece;
		const cut = safeCut(this.#held);
		const ready = this.#held.slice(0, cut);
		this.#held = this.#held.slice(cut);
		return this.#hider.text(ready, "all");
	}

	end(): string {
		const rest = this.#held;
		this.#held = "";
		return this.#hider.text(rest, "all");
	}
}

/** How much of a line without an end is held back before a part of it is let through at a space. */
const LINE_MAX = 64 * 1024;

/** The longest a private key without its end is waited for. */
const KEY_MAX = 20_000;

/** A line of JSON with a variable's name, its value still to come in a later line. */
const PAIR_START =
	/[^\n]*\\*"(?:name|key|variable)\\*"[ \t]*:(?:(?!"value)[^\n])*\n(?:(?![^\n]*"value)[^\n]*\n){0,4}$/i;

function safeCut(text: string): number {
	let cut = text.lastIndexOf("\n") + 1;
	if (cut === 0 && text.length > LINE_MAX) cut = text.lastIndexOf(" ") + 1;
	const start = [...text.matchAll(KEY_START)].at(-1)?.index;
	if (start !== undefined && start < cut && text.length - start < KEY_MAX) {
		const end = /-----END [^-\n]+-----/.exec(text.slice(start));
		if (end === null || start + end.index + end[0].length > cut) cut = start;
	}
	const from = Math.max(0, cut - 2000);
	const pair = PAIR_START.exec(text.slice(from, cut));
	return pair === null ? cut : from + pair.index;
}
