// A task's worktree on its machine, made as Rex makes its own: fetched first, then a worktree for the task's branch
// from the default remote branch, at `~/.rex/worktrees/<repo>-<hash of the main checkout>/<branch>-<id>`. A branch that
// has a worktree already keeps it; the main checkout is never one. Each step is its own run, so the page can say
// which one it is on.
import type { Checkout } from "./contract.ts";

/** Where the worktrees go on every machine, under its own home (`COMMAND_WORKTREES` on the server, for tests). */
export const WORKTREES = "~/.rex/worktrees";

/**
 * `$1` the step (`find`, `fetch`, `add` or `clone`), `$2` the repository's folder, `$3` the branch, `$4` where worktrees
 * go, `$5` the repository's address (to find it by, or clone), `$6` the worktree's own path (a task's, made again). Says one word on its first line, then `key=value` lines.
 */
export const CHECKOUT = `step=$1 branch=$3 url=$5
home() { case "$1" in "~") printf %s "$HOME";; "~/"*) printf %s "$HOME/\${1#??}";; *) printf %s "$1";; esac; }
r=$(home "$2") root=$(home "$4")
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="\${GIT_SSH_COMMAND:-ssh -o BatchMode=yes}"
say() { printf '%s\\n' "$@"; exit 0; }
case "$branch" in -*|"") say failed "detail=no branch to check out";; esac
git check-ref-format --branch "$branch" >/dev/null 2>&1 || say failed "detail=$branch is not a branch name"
origin() { git -C "$1" remote get-url origin 2>/dev/null || git -C "$1" remote get-url "$(git -C "$1" remote | head -n 1)" 2>/dev/null; }
same() { [ "$(printf %s "$1" | sed 's#^[a-z+]*://##; s#^git@##; s#:#/#; s#\\.git$##; s#/$##')" = "$(printf %s "$2" | sed 's#^[a-z+]*://##; s#^git@##; s#:#/#; s#\\.git$##; s#/$##')" ]; }
if [ "$step" = clone ]; then
	[ -n "$url" ] || say failed "detail=there is no address to clone it from"
	[ ! -e "$r" ] || [ -z "$(ls -A "$r" 2>/dev/null)" ] || say failed "detail=$r is there already and isn't a git repository"
	mkdir -p "$(dirname "$r")" || say failed "detail=$(dirname "$r") can't be made"
	said=$(git clone --quiet "$url" "$r" 2>&1) || say failed "detail=$(printf %s "$said" | tail -n 3 | tr '\\n' ' ')"
	step=find
fi
if ! git -C "$r" rev-parse --git-dir >/dev/null 2>&1; then
	[ "$step" = find ] || say missing "repo=$r"
	# Not there: the same repository elsewhere in the home, by its name, then by its address.
	name=$(basename "$r") found=
	for each in "$HOME/dev/$name" "$HOME/code/$name" "$HOME/src/$name" "$HOME/$name" "$HOME"/dev/*/"$name"; do
		git -C "$each" rev-parse --git-dir >/dev/null 2>&1 || continue
		[ -z "$url" ] || same "$(origin "$each")" "$url" || continue
		found=$each; break
	done
	if [ -z "$found" ] && [ -n "$url" ]; then
		for each in "$HOME"/dev/* "$HOME"/code/* "$HOME"/src/*; do
			[ -d "$each/.git" ] && same "$(origin "$each")" "$url" && { found=$each; break; }
		done
	fi
	[ -n "$found" ] || say missing "repo=$r"
	r=$found
fi
list=$(git -C "$r" worktree list --porcelain 2>&1) || say failed "detail=$list"
main=$(printf '%s\\n' "$list" | sed -n '1s/^worktree //p')
tree=$(printf '%s\\n' "$list" | awk -v b="branch refs/heads/$branch" '/^worktree /{w=substr($0,10)} $0==b{print w; exit}')
[ "$tree" != "$main" ] || say main "repo=$main"
# Git keeps a worktree locked while it makes it: one a dropped connection cut off is finished here, nothing in it replaced.
if [ -n "$tree" ] && printf '%s\\n' "$list" | awk -v t="worktree $tree" '/^worktree /{on=($0==t)} on && $0=="locked initializing"{f=1} END{exit !f}'; then
	if [ "$step" = add ]; then
		at=$(git -C "$tree" rev-parse --absolute-git-dir 2>/dev/null) || say failed "repo=$main" "detail=$tree was left half made: look at it, then remove it"
		[ -z "$(find "$at/locked" -mmin -2 2>/dev/null)" ] || say failed "repo=$main" "detail=its worktree is being made right now: try again in two minutes"
		git -C "$tree" reset --quiet 2>/dev/null
		git -C "$tree" checkout-index --all --quiet 2>/dev/null
		[ -z "$(git -C "$tree" status --porcelain 2>&1)" ] || say failed "repo=$main" "detail=$tree was left half made and differs from its branch: look at it first"
		git -C "$main" worktree unlock "$tree" 2>/dev/null
	else
		tree=
	fi
fi
[ -z "$tree" ] || [ ! -d "$tree" ] || say ready "repo=$main" "path=$tree" "reused=1"
remote=$(git -C "$main" remote | grep -x origin || git -C "$main" remote | head -n 1)
case "$step" in
find) say next "repo=$main";;
fetch)
	[ -n "$remote" ] || say next "repo=$main"
	said=$(git -C "$main" fetch --quiet --prune "$remote" 2>&1) || say failed "repo=$main" "detail=$(printf %s "$said" | tail -n 3 | tr '\\n' ' ')"
	say next "repo=$main";;
add) ;;
*) say failed "detail=no step $step";;
esac
git -C "$main" worktree prune 2>/dev/null
base=
if [ -n "$remote" ]; then
	defaulted() { git -C "$main" symbolic-ref --quiet --short "refs/remotes/$remote/HEAD" 2>/dev/null; }
	base=$(defaulted) || { git -C "$main" remote set-head "$remote" --auto >/dev/null 2>&1; base=$(defaulted); }
	if [ -z "$base" ]; then
		for each in main master; do
			git -C "$main" rev-parse --verify --quiet "refs/remotes/$remote/$each" >/dev/null && { base=$remote/$each; break; }
		done
	fi
fi
[ -n "$base" ] || base=HEAD
sha=$(git -C "$main" rev-parse --verify --quiet "$base^{commit}") || say failed "repo=$main" "detail=$base isn't a commit"
hash=$(printf %s "$main" | { sha256sum 2>/dev/null || shasum -a 256; } | cut -c1-12)
id=$(od -An -N12 -tx1 /dev/urandom | tr -d ' \\n')
slug=$(printf %s "$branch" | tr -c 'A-Za-z0-9._-' '-' | cut -c1-80)
path=\${6:-"$root/$(basename "$main")-$hash/$slug-$id"}
mkdir -p "$(dirname "$path")" || say failed "repo=$main" "detail=$(dirname "$path") can't be made"
if git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
	said=$(git -C "$main" worktree add --quiet "$path" "$branch" 2>&1)
elif [ -n "$remote" ] && git -C "$main" show-ref --verify --quiet "refs/remotes/$remote/$branch"; then
	said=$(git -C "$main" worktree add --quiet --track -b "$branch" "$path" "$remote/$branch" 2>&1)
else
	said=$(git -C "$main" worktree add --quiet --no-track -b "$branch" "$path" "$sha" 2>&1)
fi || say failed "repo=$main" "detail=$(printf %s "$said" | tail -n 3 | tr '\\n' ' ')"
say ready "repo=$main" "path=$path" "base=$base" "sha=$sha"`;

const KINDS = ["ready", "next", "main", "missing", "failed"] as const;

/** The script's answer, within the board's limits. */
export function checkoutOf(out: string): Checkout {
	const [word = "", ...lines] = out.trim().split("\n");
	const kind = KINDS.find((each) => each === word.trim()) ?? "failed";
	const fields = new Map(lines.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)] as const));
	const field = (key: string, max: number) => {
		const value = fields.get(key)?.trim().slice(0, max);
		return value ? { [key]: value } : {};
	};
	return {
		kind,
		...field("repo", 1000),
		...field("path", 1000),
		...field("base", 200),
		...field("sha", 80),
		...(fields.get("reused") === "1" ? { reused: true } : {}),
		...field("detail", 300),
		...(KINDS.includes(word.trim() as never) ? {} : { detail: out.trim().slice(0, 300) || "the command said nothing" }),
	};
}
