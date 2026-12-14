default:
    @just --list

check: lint typecheck test

lint:
    biome check .

typecheck:
    pnpm typecheck

test:
    pnpm test

build:
    pnpm build

# Open the unit test coverage report that just check writes
coverage: test
    xdg-open coverage/index.html

# Run the built app, such as just run --open
run *flags: build
    node --disable-warning=ExperimentalWarning dist/server/server/main.js {{ flags }}

# Run the built app in its own window
desktop: build
    electron .

# Update every lock file, then run the checks
update:
    nix flake update
    pnpm update --latest
    scripts/update-nix-hash
    just check

release-create version:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -n "$(jj diff --summary)" ]; then
        echo "The working copy has changes. Commit them first."
        exit 1
    fi
    jj git fetch
    if [ "$(jj log --no-graph -r 'main' -T commit_id)" != "$(jj log --no-graph -r 'main@origin' -T commit_id)" ]; then
        echo "Local main differs from origin. Push or rebase first."
        exit 1
    fi
    jj new main
    jq --indent 2 '.version = "{{ version }}"' package.json > package.json.tmp
    mv package.json.tmp package.json
    scripts/update-nix-hash
    git-cliff --tag "v{{ version }}" --unreleased --prepend CHANGELOG.md
    jj commit -m "chore(release): release v{{ version }}"
    jj bookmark set main -r @-
    jj git push --bookmark main
    git tag "v{{ version }}" "$(jj log --no-graph -r main -T commit_id)"
    git push origin "v{{ version }}"

# Build the AppImage into release/
release:
    #!/usr/bin/env bash
    set -euo pipefail
    rm -rf release
    mkdir release
    appimage=$(nix build .#appimage --no-link --print-out-paths)
    cp "$appimage" "release/$(basename "$appimage" | cut --delimiter=- --fields=2-)"

# Take the README screenshots again from openly licensed photos
screenshots: build
    pnpm exec tsx scripts/screenshots.ts

# Run the end-to-end tests in a browser
e2e *flags: build
    pnpm exec playwright test {{ flags }}
