// A task's checkout as it is on its machine: where its branch's worktree is, what is uncommitted, and what is on no
// remote. Changes nothing.
import type { Probed } from "./contract.ts";

/** `$1` the repository's folder, `$2` the branch, `$3` the worktree the task was launched in, `$4` a commit known to be safe. `key=value` lines. */
export const PROBE = `case "$1" in "~/"*) r="$HOME/\${1#??}";; *) r=$1;; esac
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
list=$(git -C "$r" worktree list --porcelain 2>/dev/null) || { echo "repo=missing"; exit 0; }
echo "repo=$(printf '%s\\n' "$list" | sed -n '1s/^worktree //p')"
tree=$(printf '%s\\n' "$list" | awk -v b="branch refs/heads/$2" '/^worktree /{w=substr($0,10)} $0==b{print w; exit}')
[ -n "$tree" ] || { [ -n "$3" ] && [ -d "$3" ] && tree=$3; }
git -C "$r" show-ref --verify --quiet "refs/heads/$2" && echo "branch=1"
[ -n "$tree" ] && [ -d "$tree" ] || { echo "tree="; exit 0; }
echo "tree=$tree"
echo "head=$(git -C "$tree" rev-parse --short HEAD 2>/dev/null)"
echo "dirty=$(git -C "$tree" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
safe=; [ -n "$4" ] && git -C "$tree" cat-file -e "$4^{commit}" 2>/dev/null && safe=$4
echo "unpushed=$(git -C "$tree" rev-list HEAD --not --remotes $safe 2>/dev/null | wc -l | tr -d ' ')"
up=$(git -C "$tree" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) && {
	echo "upstream=$up"
	echo "ahead=$(git -C "$tree" rev-list --count "$up..HEAD" 2>/dev/null)"
	echo "behind=$(git -C "$tree" rev-list --count "HEAD..$up" 2>/dev/null)"
}
exit 0`;

/** The script's lines as a probe of the checkout. */
export function checkoutProbeOf(out: string): Probed["checkout"] {
	const fields = new Map(
		out
			.trim()
			.split("\n")
			.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()] as const),
	);
	const count = (key: string) => {
		const value = Number(fields.get(key));
		return Number.isInteger(value) && value >= 0 ? { [key]: value } : {};
	};
	if (fields.get("repo") === "missing") return { repository: false, worktree: false };
	const tree = fields.get("tree") ?? "";
	return {
		repository: true,
		worktree: tree !== "",
		...(fields.get("branch") === "1" ? { branch: true } : { branch: false }),
		...(tree ? { path: tree.slice(0, 1000) } : {}),
		...(fields.get("head") ? { head: fields.get("head")!.slice(0, 40) } : {}),
		...(fields.get("upstream") ? { upstream: fields.get("upstream")!.slice(0, 200) } : {}),
		...count("dirty"),
		...count("unpushed"),
		...count("ahead"),
		...count("behind"),
	};
}
