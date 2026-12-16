#!/usr/bin/env bash
# The kit runner's settings for flashcards (see web-test-kit's README). The
# runner sources this file; it is not run.
# shellcheck disable=SC2034 # the kit's runner reads these after sourcing this file
KIT_LOCK_REPO=flashcards
KIT_JOBS=8
KIT_TIME_ZONE=America/Phoenix                 # Phoenix has no DST
KIT_PRECOMPILE_SCRIPT=lib/precompile.js
KIT_GUARDRAILS=("bash node_modules/web-test-kit/cache-bust.sh")
KIT_NOMATCH_LOCK_CHECK=1
