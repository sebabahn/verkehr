#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/verkehr' ] || cd '/agent/repos/verkehr' || exit $?

sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends php-cli

npm ci
