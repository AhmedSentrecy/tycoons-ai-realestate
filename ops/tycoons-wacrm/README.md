# Tycoons CRM • WhatsApp

This directory packages an independent Next.js application based on
[ArnasDon/wacrm](https://github.com/ArnasDon/wacrm/tree/183b310aa964088da1bd8acd35d97536b38ba76f)
under its MIT license. Keep the upstream LICENSE with the generated application.
The website build does not serve the resulting app or change the current CRM route.

## Prepare and verify

Run `sh ops/tycoons-wacrm/prepare.sh /absolute/path/to/new-directory`
from the website checkout. In the new directory use Node 22.12+ and run
`npm ci` and `npm test -- --maxWorkers=3`. The patch contains the actual
changes to the upstream login, inbox contact panel, navigation, API, and tests.

## Deployment

1. Use a dedicated Supabase project. Inspect its tables before applying the pinned upstream migrations in order. Never apply them to the public website database. Disable public signups in Supabase Auth, provision and verify the owner, and set the correct redirect URLs. Provision verified staff accounts privately before accepting team invitations. Confirm access to the shared inbox is appropriate for each member. WACRM team access and Sales War Room permissions are separate.
2. Populate .env.local from .env.example using the deployment secret store. Set NEXT_PUBLIC_SITE_URL to the exact HTTPS origin without a trailing slash. Set TYCOONS_OWNER_UUID to the verified owner's Auth UUID. Keep service role, encryption keys and the Meta app secret on the server. Use a fresh random 32-byte encryption key in hex. The owner password goes directly to the existing War Room login. A verified War Room owner token allows a session for the pinned UUID only. The directory cookie is encrypted, session-bound and limited to eight hours.
3. Deploy the generated directory on its own HTTPS origin using the upstream Dockerfile and `docker compose --env-file .env.local up -d --build` behind a TLS proxy. Verify /api/health, the redirect from /inbox, and X-Robots-Tag. Keep this origin out of public sitemaps, analytics and shared caches. Test the owner directory and staff access separately.
4. Keep TYCOONS_ALLOWED_LINES empty until the dedicated company number and independent WABA are verified. Set only that WABA_ID:PHONE_NUMBER_ID pair. Keep Vilartech numbers, Meta app subscriptions and existing webhooks unchanged. Configure the dedicated Meta app and /api/whatsapp/webhook in the owner's WhatsApp settings. Register only with the line owner's approval. Validate inbound text, media, assignment and a permitted reply with a consenting test contact before routing live traffic. Do not assume historical conversations are imported.
5. To roll back the application restore the previous standalone image. Do not reset the database or unregister a number on rollback. No traffic switch occurs on merge.
