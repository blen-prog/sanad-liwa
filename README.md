# SANAD at Liwa

## Changes made in the Supabase integration

- Connected the existing green and cream interface to the live Supabase project through `dist/config.js` and `dist/sync.js`.
- Added anonymous visitor sessions, shared reservations and cancellations, and synchronized inventory and donation offers.
- Added staff sign-in and verified-email activation using `sanad_claim_staff`. The reserved account still needs to be activated.
- Connected staff handovers, returns, repairs, inspection and sanitization to database-enforced state transitions.
- Updated QR passports to open the corresponding database record and the impact dashboard to use prototype activity metrics.
- Added SQL migrations for the schema and staff activation, connection checks, and test scripts.

Live API tests passed for visitor isolation, booking conflicts, cancellation and staff denial. The staff lifecycle passed with simulated identities in a rolled-back SQL test. Real verified staff sign-in remains untested. Live visitor tests left two anonymous test accounts and one cancelled booking.

A wheelchair-sharing prototype for the Tatweer Hackathon 2026, Community Track, Al Dhafra. Visitors can reserve a chair without registering. Staff manage handovers, inspection, sanitization, donations and proposed post-festival allocations.

## Run

Serve the contents of `dist/` over HTTP locally or HTTPS on a static host. No build step is needed.

```sh
python -m http.server 8000 --directory dist --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ . The included configuration connects to the SANAD Supabase project. The website needs an internet connection. The Supabase browser client and QR encoder are bundled locally. Use separate browser profiles for visitor and staff sessions.

## Staff activation

Open Staff and sign in with an existing verified staff account. For first activation, enter the reserved email and a new password of at least eight characters, then select **Activate reserved account**. Supabase sends a verification link when the user initiates registration. Verify the email and return to Staff to sign in. The server claims the pending reservation only for a verified, non-anonymous account with the matching email. Unreserved accounts receive no staff access.

The reserved address has not been activated by this work. No invitation or verification email was sent. The website owner must configure the actual site URL and allowed redirect URLs in Supabase Auth before using email links on a hosted site. The staff session stays in memory and ends on reload.

## Shared operation

The visitor session is anonymous and stored in the browser. Clearing site data removes access to that visitor's private bookings. Staff authorization and state transitions are enforced by database functions. The interface refreshes shared data every ten seconds while visible and on focus. QR codes open the chair's passport on the current site. Phone scans require a reachable HTTPS deployment. No public deployment is included.

The demonstration uses one illustrative day, 09:00–21:00 UAE time, with 15-minute increments. Returned chairs remain unavailable until inspection and sanitization are recorded. Hospital transfers are simulations. All dashboard figures reflect database activity in this prototype, including test activity. No field outcomes or unique visitors are measured.

## Evidence and proposal

SANAD began with four HCT Sharjah students and placed second at the 2026 HCT NEA Pitch Competition. [Khaleej Times](https://www.khaleejtimes.com/ramadan/uae-ramadan-women-charity) reported about 75 chairs in an independent UAE initiative. That fleet does not belong to SANAD.

[Abu Dhabi Media Office](https://www.mediaoffice.abudhabi/en/arts-culture/hamdan-bin-zayed-attends-opening-of-liwa-international-festival-2027-liwa-2027/) lists Al Dhafra Hospitals – SEHA among Liwa festival collaborators. SANAD proposes exploring post-festival redistribution with SEHA. No partnership, endorsement, physical pilot, sponsorship or subscription has been confirmed.

## Files and verification

- `dist/` contains the existing interface, shared synchronization, QR encoders and public project configuration.
- `supabase/migrations/` contains the base schema and staff activation migration for a fresh project. Read SUPABASE.md before using them.
- `tests/live-api.mjs` is an opt-in live API test. It creates anonymous users and a cancelled test booking that remain in the project.
- `tests/rollback-simulated-staff.sql` tests the lifecycle using simulated JWT claims inside a rolled-back transaction.
- `tests/rollback.sql` requires an activated staff account and rolls back test data.
- `tests/connect.test.mjs` tests the connection preflight with synthetic responses.

Live checks passed for public RPC access, two anonymous sessions, concurrent booking conflicts, privacy, cancellation and staff denial. The rollback test passed for staff review, checkout, return, repair, inspection, sanitization and transfer. Actual verified staff sign-in and email activation remain untested until the reserved user activates their account.

The earlier interface walkthrough involved an event volunteer and a potential donor. Further field testing is needed for the current workflows. Before a physical pilot, validate safety and hygiene procedures, privacy and retention, anti-abuse controls and accessibility with qualified partners.
