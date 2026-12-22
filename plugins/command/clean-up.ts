// Removing a task's worktree on its machine. The one found by the task's branch, never the main checkout and never by
// force: git itself refuses one with changes, and uncommitted work is committed first only when the person said so.
import type { Cleaned } from "./contract.ts";

/** `$1` the repository's folder, `$2` the branch, `$3` 1 to commit what is uncommitted. Says one word, then why. */
export const CLEAN_UP = `case "$1" in "~/"*) r="$HOME/\${1#??}";; *) r=$1;; esac
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
list=$(git -C "$r" worktree list --porcelain 2>/dev/null) || { echo none; exit 0; }
main=$(printf '%s\\n' "$list" | sed -n '1s/^worktree //p')
tree=$(printf '%s\\n' "$list" | awk -v b="branch refs/heads/$2" '/^worktree /{w=substr($0,10)} $0==b{print w; exit}')
[ -n "$tree" ] || { echo none; exit 0; }
[ "$tree" != "$main" ] || { echo main; exit 0; }
if [ -n "$(git -C "$tree" status --porcelain)" ]; then
	[ "$3" = 1 ] || { echo dirty; exit 0; }
	said=$(git -C "$tree" add -A 2>&1 && git -C "$tree" commit -qm "chore: preserve uncommitted work" 2>&1) || { echo "failed $said"; exit 0; }
fi
said=$(git -C "$r" worktree remove "$tree" 2>&1) && echo "removed $tree" || echo "failed $said"`;

const KINDS = ["removed", "none", "dirty", "main", "failed"] as const;

export function cleanedOf(out: string): Cleaned {
	const [word = "", ...rest] = out.trim().split(" ");
	const kind = KINDS.find((each) => each === word) ?? "failed";
	const detail = rest.join(" ").slice(0, 300);
	return { kind, ...(detail ? { detail } : {}) };
}
