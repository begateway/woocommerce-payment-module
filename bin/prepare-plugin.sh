#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
slug=wc-begateway-payment
stage="$root/dist/$slug"

# Only the plugin is distributable; future repository-root files cannot leak in.
test -f "$root/$slug/wc-begateway.php"
test ! -L "$root/dist"
test ! -L "$stage"
mkdir -p "$stage"
rsync -a --safe-links --delete --delete-excluded --exclude-from="$root/.distignore" \
	"$root/$slug/" "$stage/"

# Fail before publishing an empty/broken plugin or accidentally exposing tests.
for file in wc-begateway.php readme.txt vendor/autoload.php \
	assets/js/frontend/blocks.js assets/js/frontend/blocks.asset.php; do
	test -f "$stage/$file"
done
if [[ -n "$(find "$stage" \( -name CLAUDE.md -o -name tests -o -name test -o -name node_modules \) -print -quit)" ]]; then
	echo 'Development files found in release payload' >&2
	exit 1
fi

printf 'Prepared filtered plugin files: %s\n' "$stage"
