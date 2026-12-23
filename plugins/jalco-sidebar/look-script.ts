// What a session's checkout is and which programs listen in it, asked of its machine by `sh` (macOS and Linux). The
// folder comes as an argument, never in the text. A program counts where it was started in the same checkout, so a
// worktree inside the main one keeps its own; its name is its package's or its file's, and its arguments stay there.
export const LOOK = `PATH="$PATH:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin"
d=$1
case "$d" in "~/"*) d="$HOME/\${d#??}";; esac
while [ ! -d "$d" ] && [ "$d" != / ] && [ "$d" != . ]; do d=$(dirname -- "$d"); done
top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || exit 0
printf 'top\\t%s\\n' "$top"
printf 'branch\\t%s\\n' "$(git -C "$top" symbolic-ref --short -q HEAD || git -C "$top" rev-parse --short HEAD 2>/dev/null)"
printf 'changes\\t%s\\n' "$(git -C "$top" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
[ "$(git -C "$top" rev-parse --path-format=absolute --git-dir)" = "$(git -C "$top" rev-parse --path-format=absolute --git-common-dir)" ] || printf 'worktree\\t1\\n'
if command -v lsof >/dev/null 2>&1; then
	at=$(lsof -nP -iTCP -sTCP:LISTEN -Fpn 2>/dev/null | awk '/^p/{p=substr($0,2)} /^n/{n=$0; sub(/.*:/,"",n); print p"\\t"n}' | sort -u)
	pids=$(printf '%s\\n' "$at" | cut -f1 | sort -u | paste -sd, -)
	[ -n "$pids" ] || exit 0
	where=$(lsof -a -d cwd -p "$pids" -Fpn 2>/dev/null | awk '/^p/{p=substr($0,2)} /^n/{print p"\\t"substr($0,2)}')
elif command -v ss >/dev/null 2>&1; then
	at=$(ss -ltnpH 2>/dev/null | awk '{n=$4; sub(/.*:/,"",n); while (match($0,/pid=[0-9]+/)) {print substr($0,RSTART+4,RLENGTH-4)"\\t"n; $0=substr($0,RSTART+RLENGTH)}}' | sort -u)
	where=$(printf '%s\\n' "$at" | cut -f1 | sort -u | while read -r p; do c=$(readlink "/proc/$p/cwd" 2>/dev/null) && printf '%s\\t%s\\n' "$p" "$c"; done)
else exit 0
fi
printf '%s\\n' "$where" | while IFS="$(printf '\\t')" read -r p c; do
	case "$c/" in "$top"/*) ;; *) continue;; esac
	[ "$(git -C "$c" rev-parse --show-toplevel 2>/dev/null)" = "$top" ] || continue
	name=$(ps -o args= -p "$p" 2>/dev/null | sed -nE 's#^[^ ]+ .*node_modules/(\\.bin/)?(@[^/ ]+/[^/ ]+|[^/ ]+).*#\\2#p')
	[ -n "$name" ] || name=$(ps -o comm= -p "$p" 2>/dev/null | sed 's#.*/##')
	printf '%s\\n' "$at" | awk -F'\\t' -v p="$p" -v n="$name" '$1==p{print "port\\t"$2"\\t"n}'
done`;
