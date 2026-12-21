#!/bin/sh
# App-local SVG renderer: works on macOS and Linux without global image tools.
set -eu
cd "$(dirname "$0")/.."
node scripts/icons.mjs
