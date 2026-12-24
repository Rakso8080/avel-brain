#!/bin/sh
# Fails the build or server start when a public asset the app loads at runtime
# is missing or empty. Run from the app root, or pass the app root as $1.
set -eu

root="${1:-.}"
missing=0

for asset in \
  public/neural/brain.bin \
  public/manifest.webmanifest \
  public/icon-192.png \
  public/icon-512.png \
  public/apple-touch-icon.png
do
  path="$root/$asset"
  if [ ! -s "$path" ]; then
    echo "AVEL BRAIN: required public asset is missing or empty: /$asset (looked at $path)" >&2
    missing=1
  fi
done

if [ "$missing" -ne 0 ]; then
  echo "AVEL BRAIN: public assets check failed. The image or build is incomplete." >&2
  exit 1
fi
