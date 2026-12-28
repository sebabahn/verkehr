#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/verkehr' ] || cd '/agent/repos/verkehr' || exit $?

exec php -S 0.0.0.0:8000
