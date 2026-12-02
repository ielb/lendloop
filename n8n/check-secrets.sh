#!/bin/sh
# INT-3 / PRD test 23: fail if any secret value from n8n/.env appears in tracked-able files.
cd "$(dirname "$0")/.." || exit 1
status=0
for name in N8N_WEBHOOK_SECRET CONVEX_INBOUND_SECRET N8N_OWNER_PASSWORD; do
  value=$(grep "^$name=" n8n/.env | cut -d= -f2-)
  [ -z "$value" ] && continue
  if grep -rIlF --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude='.env*' -- "$value" . ; then
    echo "LEAK: $name found in the files above"; status=1
  fi
done
[ $status -eq 0 ] && echo "No secrets found outside .env files."
exit $status
