-- Run as project owner only when reserving access for a new staff member.
-- Replace the placeholder. This creates a pending reservation only.
-- The staff member must register, verify their email, and sign in to claim it.
begin;
do $$
declare account_email text := 'replace-me@example.com';
begin
  if account_email='replace-me@example.com' then raise exception 'Enter a staff email first'; end if;
  insert into sanad_private.staff_pending(email_digest)
    values(encode(sha256(convert_to(lower(btrim(account_email)),'UTF8')),'hex'))
    on conflict do nothing;
end;
$$;
commit;
