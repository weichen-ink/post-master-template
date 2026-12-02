#!/usr/bin/env bash

# Vercel skips the build on exit 0 and continues on exit 1.
if [[ "$(git log -1 --format=%s)" != 'chore(config): update site.config.json via Post Master [skip ci]' ]]; then
    exit 1
fi

previous=${VERCEL_GIT_PREVIOUS_SHA:-}
if [[ ! "$previous" =~ ^[0-9a-f]{40}$ ]] ||
    ! git merge-base --is-ancestor "$previous" HEAD; then
    exit 1
fi

# Only defer builds when site.config.json changed. Post Master may upload
# content-addressed branding images in the same commit.
git diff --quiet HEAD^ HEAD -- site.config.json
if [[ $? -ne 1 ]]; then
    exit 1
fi

if git diff --quiet "$previous" HEAD -- . \
    ':(exclude)site.config.json' \
    ':(exclude,glob)src/assets/site-logo-*.*' \
    ':(exclude,glob)src/assets/site-favicon-*.*' \
    ':(exclude,glob)src/assets/site-og-*.*' \
    ':(exclude,glob)src/assets/watermark/wm-light-*.*' \
    ':(exclude,glob)src/assets/watermark/wm-dark-*.*'; then
    exit 0
fi

exit 1
