-- Follow the base migration on a fresh project.
-- The target project already has these objects. Do not rerun without review.
begin;
create table if not exists sanad_private.staff_pending (
  email_digest text primary key check (length(email_digest)=64),
  created_at timestamptz not null default now()
);
alter table sanad_private.staff_pending enable row level security;
revoke all on sanad_private.staff_pending from public,anon,authenticated;

create or replace function sanad_private.claim_staff() returns boolean
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  digest_key text;
begin
  if me is null or coalesce(auth.jwt()->>'is_anonymous','true')<>'false' then return false; end if;
  if sanad_private.is_staff() then return true; end if;
  select encode(sha256(convert_to(lower(btrim(u.email)),'UTF8')),'hex')
    into digest_key from auth.users u
    where u.id=me and u.email_confirmed_at is not null and u.is_anonymous is false;
  if digest_key is null then return false; end if;
  delete from sanad_private.staff_pending where email_digest=digest_key;
  if found then
    insert into sanad_private.staff(user_id) values(me) on conflict do nothing;
  end if;
  return sanad_private.is_staff();
end;
$$;
create or replace function public.sanad_claim_staff() returns boolean
language sql volatile security invoker set search_path='' as $$
  select sanad_private.claim_staff();
$$;
revoke execute on function sanad_private.claim_staff(),public.sanad_claim_staff() from public,anon,authenticated;
grant execute on function sanad_private.claim_staff(),public.sanad_claim_staff() to authenticated;
notify pgrst, 'reload schema';
commit;
