#!/bin/bash
set -euo pipefail

if [ ! -d "specs" ]; then
  echo "specs/ is missing. Create the specs folder before continuing." >&2
  exit 1
fi

spec_count="$(find specs -maxdepth 1 -type f -name '*.md' ! -name '_template.md' ! -name 'README.md' | wc -l | tr -d ' ')"

if [ "${spec_count}" = "0" ]; then
  echo "No task spec found in specs/. Add a YYYY-MM-DD-short-slug.md spec before you change code." >&2
  exit 1
fi
