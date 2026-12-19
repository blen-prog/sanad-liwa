# Supabase setup and maintenance

Project: `vhjuoyfayibikpptbjgx`

The supplied frontend is configured with the project's publishable key. Publishable keys are intended for browser use. Never include a secret key, service-role key, database password or personal access token in the frontend or repository.

## Existing project

The target project already contains the SANAD schema, tables, RPCs and pending staff reservation. Do not rerun the base migration on it. Inspect the live schema and permissions before applying any changes. The private schema is not exposed through the Data API. Keep RLS enabled and anonymous sign-ins and email verification enabled.

The public RPCs are `sanad_snapshot`, `sanad_change` and `sanad_claim_staff`. The private functions enforce ownership, staff membership and chair state. Chair row locks serialize booking attempts. Public snapshots contain blocked intervals and aggregate metrics. Private bookings and offers are restricted to their owners and authorized staff. Photos are fetched separately by staff.

## Fresh project

Review and apply the migrations in order using the SQL Editor or migration tooling. Configure Auth email confirmation and anonymous sign-ins. Update the project URL and publishable key in `dist/config.js`. The included `connect.mjs` preflight is locked to the original project, so update its project constant before using it for a different project.

To reserve a new staff email, edit the placeholder in `supabase/add-staff.sql` and run it as the project owner. The script only creates a pending reservation. The user activates through Staff, verifies their email and signs in. A verified claim consumes the pending reservation and creates staff membership. No invitation is sent by the SQL.

## Testing

```sh
node tests/connect.test.mjs
```

For an approved live test, set `SANAD_LIVE_TEST=1` and run `node tests/live-api.mjs`. This creates two anonymous Auth users and a cancelled test booking. It does not send email or delete records. Run the rollback SQL in the SQL Editor for simulated staff lifecycle checks. The simulated test temporarily grants membership within its transaction and rolls back.

To verify real staff authentication, use the reserved account after email verification in a separate browser profile. Test review and handover with fictional data. Configure allowed redirect URLs for the actual site origin before activation. Do not publish or modify GitHub without the owner's approval.

## Limits

The event day is illustrative and fixed. Anonymous accounts lack recovery after browser storage is cleared. Photos are compressed and stored privately in the offers table. Review retention, consent, rate limits, CAPTCHA integration, dependency security and backup procedures before a pilot. Hospital allocations are simulated and no information is sent to SEHA.
