# Mandatory unified CRM intake
Owner requirement, 2026-12-08: every business website form and product/client registration must feed Work Hub CRM. Every future product must implement CRM integration before public release.

## Scope and routing
- Website enquiries, demo requests, quote requests, contact forms and product registration (free Lite, trial, paid, institutional).
- Support, employment, payment and other purpose-specific forms: route to the appropriate restricted Work Hub workflow, using only necessary contact/event information in CRM. Do not automatically add them to marketing.
- Existing active sources: Nano Bridge Education (nbedu.org), Nanotechnology IT Solutions (nanotechnology6.co.za), Smart Madrasah Lite (madrasah.nbedu.org).
- For client-owned websites, use explicit client authorization, segregated access, and the intended data controller's instructions. Never reuse their visitor contacts for Nano marketing without appropriate permission.
- Every site/product has a distinct source identifier, authorized domain and integration credential. No browser secret for product-registration integration.
- Website contact forms use existing POST /api/leads with source form key and domain checks; product signups require authenticated server-to-server verified-event intake, idempotent event IDs, and durable retry.

## Contact and marketing lifecycle
Store minimal name, verified email where applicable, optional business phone, source/product, event type, plan, registration/enquiry date, lifecycle, and separate marketing consent status (unknown/opted-in/opted-out), timestamp, notice version and evidence. Match contacts by normalized email with tenant boundaries; preserve source history; do not merge unrelated tenants or overwrite opt-outs. Keep separate product registrations per contact. Never pass passwords, auth tokens, payment credentials, child or sensitive learning information. Children are excluded from marketing lists. Marketing exports include only eligible consenting contacts and honor suppression/withdrawals.

## Release acceptance
- Inventory every live form and registration route; confirm destination, consent wording and tenant ownership.
- Verify source-specific intake and exactly-once behavior under retry.
- Test valid/invalid submit, consent/no consent, withdrawal, duplicate and CRM outage; show clear status without blocking core signup on transient CRM failures.
- Verify source/product in CRM and marketing filters; ensure role/tenant access restrictions.
- Use synthetic test identities; never send marketing messages without authorization.
- Mark each integration live only after deployment and end-to-end verification.
