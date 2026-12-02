# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date range, and lenders approve, decline and mark loans returned. n8n workflows send the request notifications and daily overdue reminders. Calls in both directions are signed with HMAC, write-backs are idempotent, and failed runs show up in the app.

**Stack:** Next.js 16 (App Router), Clerk, Convex, n8n 3.4.1, TypeScript, Tailwind 4.

## Run it locally

Needs Node 20+ and Docker.

```sh
npm install
cp .env.example .env.local      # then fill in, or run the two setup commands below
npx convex dev                  # local Convex backend on :3210, HTTP actions on :3211
npm run dev                     # app on http://localhost:3100
cd n8n && docker compose up -d  # n8n on :5678, Mailpit inbox on http://localhost:8026
```

First-time setup:

1. **Convex:** `CONVEX_AGENT_MODE=anonymous npx convex dev` creates a local deployment with no Convex account and writes its URLs to `.env.local`. Plain `npx convex dev` also works if you log in.
2. **Clerk:** `npx clerk init --accountless` writes development keys to `.env.local`. In Clerk, add a JWT template named `convex` with the claims `{"aud":"convex","name":"{{user.full_name}}","given_name":"{{user.first_name}}","email":"{{user.primary_email_address}}"}` (Convex reads name, first name and email from it; without them notification emails have no recipient), then set `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-instance>.clerk.accounts.dev`.
3. **Secrets:** create `n8n/.env` from the n8n block in `.env.example`, using `openssl rand -hex 32` for each secret. Set the same values in Convex:
   ```sh
   npx convex env set N8N_WEBHOOK_SECRET <same as n8n/.env>
   npx convex env set CONVEX_INBOUND_SECRET <same as n8n/.env>
   npx convex env set N8N_WEBHOOK_URL http://localhost:5678/webhook/lendloop-request
   npx convex env set APP_TIMEZONE Europe/Paris
   ```
4. **n8n:** create the owner account at http://localhost:5678 (use the `N8N_OWNER_*` values), then import and publish the workflows. Import with n8n stopped, because importing into a running n8n can hang:
   ```sh
   cd n8n
   docker compose stop n8n
   docker compose run --rm -T -v "$PWD/mailpit-credential.json:/tmp/cred.json:ro" n8n import:credentials --input=/tmp/cred.json
   for f in error-handler overdue-reminder request-notification; do
     docker compose run --rm -T n8n import:workflow --input=/workflows/$f.json; done
   docker compose up -d n8n
   for id in LLErrorHandler01 LLOverdueRemind1 LLRequestNotify1; do
     docker compose exec -e N8N_RUNNERS_BROKER_PORT=5690 -e N8N_PORT=5691 n8n n8n publish:workflow --id=$id; done
   ```
5. **First admin:** sign in once, then run `npx convex run admin:promote '{"email":"you@example.com"}'`.

Clerk test users sign in with any `+clerk_test` email (for example `ann+clerk_test@example.com`) and the code `424242`.

## Workflows

| Workflow | Trigger | Does |
| -------- | ------- | ---- |
| `LendLoop: request notification` | Webhook from Convex on every request status change | Checks the signature (raw body, 5-minute window, constant-time compare), replies 200, skips keys it has already processed, emails the recipient, writes back `notification_sent` |
| `LendLoop: overdue reminders` | Every day at 09:00 (plus "Run now") | Fetches overdue loans from the signed `GET /overdue-loans`, emails one borrower at a time, writes back `reminder_sent` or `reminder_failed` |
| `LendLoop: error handler` | Any failed run of the two above | Writes `workflow_failed` to Convex (email addresses scrubbed). The failure shows in Admin → Automation |

Run the reminders by hand:

```sh
docker compose -f n8n/docker-compose.yml exec -e N8N_RUNNERS_BROKER_PORT=5690 -e N8N_PORT=5691 n8n n8n execute --id=LLOverdueRemind1
```

## Checks

```sh
npm test               # Convex tests: permissions, state machine, HMAC, idempotency, retries
npx tsc --noEmit
npm run check:secrets  # no secret value from n8n/.env appears anywhere in the repo
```
