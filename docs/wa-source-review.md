# WhatsApp source review

## Scope and rollout

The existing owner/editor import action checks the JSON in wa_message_log.ai_units.
It does not acquire files, invoke models, write transcripts, change the schedule, or approve units.
**Before enabling this version**, the authorized reading workflow must supply the two
transcripts described below. Existing units-only readings return two_readings_required
and stay for review. No new permission, database column, upload path or backfill is included.
The separate automatic intake_batch action does not supply transcripts. It shares
the identity and approval safeguards but does not gain evidence of a second reading.

## Reading from the original

Use two existing Codex chats with different readers and the already authorized tools.
Give each the same original message and attachments, independently. The reviewer starts
from the original and cannot see the first transcription, selected units or admin results.
Keep private material outside Git. The reader labels and opened flags are attestations.
Agreement cannot prove independence, receipt of every file or correctness of both readings.

1. Use text only when kind is text with no file_name or media URL signal. A caption
   never replaces a declared attachment. Missing, inaccessible, ambiguous or incomplete
   media stays for review. An upstream omission of every media signal is undetectable.
2. For images and scanned PDFs, zoom in, check column headers and footnotes, and
   count rows on each page **before filtering**. For text PDFs extract page by page and
   compare the table alignment visually. Use pdf_scan for mixed pages. For Excel inspect
   all tabs, including hidden rows and filtered ranges, and reconcile counts per tab.
   Verify every numeric table visually. Keep the total, deposit, subsequent payments,
   duration, unit, phase and availability together for each plan.
3. Reconcile both complete readings before transfer. Resolve differences by returning
   to the source. Never fill payment terms from another unit or a project default.
   Missing or uncertain availability stays unresolved. A missing listing never means sold.

## Data contract

See [synthetic fixtures](../scripts/wa-import-readings/source.test.ts) for executable examples.
Run checkReading(log, raw) locally before submitting a reading through an authorized workflow.
The same check runs at import. A null result means the supplied evidence agrees.

- raw.verification contains two records with distinct reader labels, numeric log_id,
  route (text, image, pdf_text, pdf_scan or sheet), opened for media, zoomed for visual
  routes, parts and offers. Each part has a stable name and a count of data rows, rows.
  Include zero-row tabs. Number data rows from one within each part. Split a photo
  containing a promotion and a table into named parts.
- Each offer uses part, row and plan_id to locate the original, plus the existing unit
  fields, availability_status and mode (cash or installment). Use integer EGP totals,
  down_payment_text, integer months and later (an empty string only if there is no
  subsequent payment). Preserve timing and fees. Encode installments_text as whole
  years or months followed by the exact later text when present, for example
  `3 years | 5% after 6 months`. A temporary plan goes to separate offer review.
- raw.units contains the winning available installment row per developer, project,
  phase, type, bedrooms, finishing and delivery, plus excluded availability rows for
  accounting. Compare total first, then longest term on equal total. Keep cash in the
  evidence only. Never mix fields across rows. An unresolved tie stops import.

## Verification

Run from the repository root with dependencies installed and Deno available.

```sh
node --import tsx scripts/wa-import-readings/source.test.ts
deno check --no-lock --no-config server/wa-inbox/source.ts
deno run --no-lock --no-config --allow-net=127.0.0.1 --allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY --import-map=scripts/wa-import-readings/import_map.json scripts/wa-import-readings/test.ts
```

The second test suite uses a loopback handler and an in-memory database. It exercises
the real import and blocked approval paths. It does not test a live write or the site.
Import compares the stored inbox row to the normalized selection by dedupe key. The
original JSON retains a normalized snapshot for newly imported rows. Approval rechecks
the saved fields and reads pending rows and message dates directly. Never use list for
read-only verification because it performs housekeeping. Reconcile any changed field
against the original before approval. Older rows lack this snapshot.

No shared developer unit code is exposed on both sides of this path. Replacement needs
a unique match on project ID, phase, type, bedrooms and exact area. Missing identity,
competing plans on the same Cairo day, stale evidence and truncated candidate sets
block approval. Readback is a point-in-time check, not a transactional lock.
After a separately authorized deployment, verify an approved row on the customer page
against the same source, including later payments and expiry.
