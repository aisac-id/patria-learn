#!/usr/bin/env bash
# The reminders of sessions, every 10 minutes by patria-reminders.timer: a mail to both people, a day and an hour before
# it starts. Without a mail server in the settings it does nothing, and starts no container for that.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

say() { printf '%s\n' "$*"; }
setting() {
  local line
  line=$(grep -E "^$1=" server.env 2>/dev/null | tail -n 1 || true)
  line=${line#*=}
  line=${line%$'\r'}
  line=${line#\"}
  line=${line%\"}
  line=${line#\'}
  printf '%s' "${line%"'"}"
}

if [[ -z $(setting SMTP_HOST) ]]; then
  say "SMTP_HOST is empty, so no reminders are sent."
  exit 0
fi
exec bash server/ops.sh send-reminders
