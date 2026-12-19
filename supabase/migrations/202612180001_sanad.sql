-- SANAD at Liwa. Run once on a fresh Supabase project.
-- One illustrative festival day. All intervals are UAE minutes, [start,end).
begin;
create schema sanad_private;
revoke all on schema sanad_private from public, anon, authenticated;
grant usage on schema sanad_private to anon, authenticated;

create table sanad_private.staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table sanad_private.offers (
  ref text primary key default ('DON-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
  owner_id uuid not null,
  model text not null check (length(btrim(model)) between 1 and 80),
  condition_label text not null check (condition_label in ('Good','Needs review')),
  photo text check (octet_length(photo) <= 524288 and left(photo,26) = 'data:image/jpeg;base64,/9j'),
  decision text not null default 'Pending review' check (decision in ('Pending review','Accepted for inspection','Declined')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewer uuid
);
create table sanad_private.chairs (
  id text primary key,
  state text not null check (state in ('ready','out','inspect','clean','repair','pool')),
  offer_ref text unique references sanad_private.offers(ref)
);
create table sanad_private.loans (
  ref text primary key default ('LIWA-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
  owner_id uuid not null,
  chair_id text not null references sanad_private.chairs(id),
  start_min int not null check (start_min >= 540 and start_min % 15 = 0),
  end_min int not null check (end_min <= 1260 and end_min % 15 = 0 and end_min > start_min),
  status text not null check (status in ('reserved','collected','requested','returned','complete','cancelled')),
  created_at timestamptz not null default now(),
  history jsonb not null default '{}'::jsonb
);
create index loans_by_chair on sanad_private.loans(chair_id,status);
create unique index one_out_per_chair on sanad_private.loans(chair_id)
  where status in ('collected','requested','returned');
create index loans_by_owner on sanad_private.loans(owner_id);
create index offers_by_owner on sanad_private.offers(owner_id);
create table sanad_private.events (
  seq bigint generated always as identity primary key,
  chair_id text not null references sanad_private.chairs(id),
  event text not null,
  actor uuid,
  occurred_at timestamptz not null default now()
);
create index events_by_chair on sanad_private.events(chair_id,seq);
alter table sanad_private.staff enable row level security;
alter table sanad_private.offers enable row level security;
alter table sanad_private.chairs enable row level security;
alter table sanad_private.loans enable row level security;
alter table sanad_private.events enable row level security;
-- No direct client table policies. Private functions enforce authorization.
revoke all on all tables in schema sanad_private from public,anon,authenticated;
revoke all on all sequences in schema sanad_private from public,anon,authenticated;

insert into sanad_private.chairs(id,state) values ('LW-001','ready'),('LW-002','ready'),('LW-003','ready');
insert into sanad_private.events(chair_id,event,occurred_at)
  select id,'pass',now()-interval '15 minutes' from sanad_private.chairs;
insert into sanad_private.events(chair_id,event) select id,'clean' from sanad_private.chairs;

create function sanad_private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from sanad_private.staff s where s.user_id = auth.uid())
     and coalesce(auth.jwt()->>'is_anonymous','false') = 'false';
$$;

-- Visitors receive public records, anonymous busy intervals and only their own private rows.
-- Staff must explicitly request desk mode. Photos are never in a bulk response.
create function sanad_private.snapshot(p_desk boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  desk boolean := coalesce(p_desk,false);
begin
  if desk and not sanad_private.is_staff() then
    raise exception 'STAFF_REQUIRED' using errcode='42501';
  end if;
  return jsonb_build_object(
    'desk',desk,
    'chairs',coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id,'state',c.state,
      'offer',case when desk or o.owner_id=me then c.offer_ref end,
      'reported',case when desk then o.condition_label end,
      'log',coalesce((select jsonb_agg(jsonb_build_array(e.event,e.occurred_at) order by e.seq)
        from sanad_private.events e where e.chair_id=c.id and
          (desk or e.event in ('approved','pass','fail','clean','repair','pool','returned'))),'[]'::jsonb)
      ) order by c.id) from sanad_private.chairs c
      left join sanad_private.offers o on o.ref=c.offer_ref),'[]'::jsonb),
    'busy',coalesce((select jsonb_agg(jsonb_build_object('id',l.chair_id,'start',l.start_min,'end',l.end_min,
      'windowId','custom','status','reserved') order by l.ref)
      from sanad_private.loans l where l.status in ('reserved','collected','requested')),'[]'::jsonb),
    'loans',coalesce((select jsonb_agg(jsonb_build_object('id',l.chair_id,'reference',l.ref,
      'start',l.start_min,'end',l.end_min,'windowId','custom','history',l.history,'status',l.status)
      order by l.created_at,l.ref) from sanad_private.loans l where desk or l.owner_id=me),'[]'::jsonb),
    'offers',coalesce((select jsonb_agg(jsonb_build_object('reference',o.ref,'model',o.model,
      'condition',o.condition_label,'reviewStatus',o.decision,'reviewedAt',o.reviewed_at,
      'hasPhoto',o.photo is not null) order by o.created_at,o.ref)
      from sanad_private.offers o where desk or o.owner_id=me),'[]'::jsonb),
    'metrics',(select jsonb_build_object('checkouts',count(*),'distinctChairs',count(distinct chair_id))
      from sanad_private.loans where history ? 'collected')
  );
end;
$$;

create function sanad_private.change(p_action text, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  admin boolean := sanad_private.is_staff();
  cid text := p_data->>'id';
  refno text := p_data->>'reference';
  act text := p_action;
  ch sanad_private.chairs%rowtype;
  loan sanad_private.loans%rowtype;
  offer sanad_private.offers%rowtype;
  first_min int;
  last_min int;
  target text;
  decision_label text;
begin
  if me is null then raise exception 'LOGIN_REQUIRED' using errcode='42501'; end if;
  if act is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_REQUEST'; end if;
  if act not in ('book','donate','cancelled','requested') and not admin then
    raise exception 'STAFF_REQUIRED' using errcode='42501';
  end if;
  if act = 'donate' then
    if octet_length(p_data::text)>530000 then raise exception 'PHOTO_TOO_LARGE'; end if;
    perform pg_advisory_xact_lock(hashtextextended(me::text,0));
    if (select count(*) from sanad_private.offers where owner_id=me and created_at>now()-interval '1 hour')>=10 then
      raise exception 'DEMO_LIMIT';
    end if;
    insert into sanad_private.offers(owner_id,model,condition_label,photo)
      values(me,btrim(p_data->>'model'),p_data->>'condition',p_data->>'photo') returning ref into refno;
    return jsonb_build_object('reference',refno);
  end if;
  if act in ('review','photo') then
    select * into offer from sanad_private.offers where ref=refno for update;
    if not found then raise exception 'RECORD_CHANGED'; end if;
    if act='photo' then return jsonb_build_object('photo',offer.photo); end if;
    if offer.decision='Accepted for inspection' or offer.decision is distinct from p_data->>'before' then
      raise exception 'RECORD_CHANGED';
    end if;
    decision_label := p_data->>'decision';
    update sanad_private.offers set decision=decision_label,reviewed_at=now(),reviewer=me where ref=refno;
    if decision_label='Accepted for inspection' then
      cid := 'LW-D'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
      insert into sanad_private.chairs(id,offer_ref,state) values(cid,refno,'inspect');
      insert into sanad_private.events(chair_id,event,actor) values(cid,'approved',me);
    end if;
    return jsonb_build_object('reference',refno,'id',cid);
  end if;

  -- Always lock the chair before its loan. Competing browsers serialize here.
  if act in ('cancelled','collected','requested','returned') then
    select chair_id into cid from sanad_private.loans where ref=refno and (admin or owner_id=me);
  end if;
  select * into ch from sanad_private.chairs where id=cid for update;
  if not found then raise exception 'RECORD_CHANGED'; end if;
  if act='book' then
    first_min := (p_data->>'start')::int;
    last_min := (p_data->>'end')::int;
    if ch.state<>'ready' or exists (
      select 1 from sanad_private.loans where chair_id=cid and status in ('reserved','collected','requested')
        and start_min<last_min and end_min>first_min
    ) then raise exception 'NOT_AVAILABLE'; end if;
    insert into sanad_private.loans(owner_id,chair_id,start_min,end_min,status,history)
      values(me,cid,first_min,last_min,'reserved',jsonb_build_object('reserved',now())) returning ref into refno;
    act := 'reserved';
  elsif act in ('cancelled','collected','requested','returned') then
    select * into loan from sanad_private.loans where ref=refno and chair_id=cid for update;
    if not found or loan.status is distinct from p_data->>'before' then raise exception 'RECORD_CHANGED'; end if;
    if act='cancelled' and loan.status='reserved' and loan.owner_id=me then null;
    elsif act='requested' and loan.status='collected' and loan.owner_id=me and ch.state='out' then null;
    elsif act='collected' and admin and loan.status='reserved' and ch.state='ready' then target:='out';
    elsif act='returned' and admin and loan.status in ('collected','requested') and ch.state='out' then target:='inspect';
    else raise exception 'RECORD_CHANGED'; end if;
    update sanad_private.loans set status=act,history=history||jsonb_build_object(act,now()) where ref=refno;
  else
    if ch.state is distinct from p_data->>'before' then raise exception 'RECORD_CHANGED'; end if;
    target := case
      when act='pass' and ch.state='inspect' then 'clean'
      when act='fail' and ch.state in ('inspect','ready') then 'repair'
      when act='repair' and ch.state='repair' then 'inspect'
      when act='clean' and ch.state='clean' then 'ready'
      when act='pool' and ch.state='ready' and not exists(
        select 1 from sanad_private.loans where chair_id=cid and status in ('reserved','collected','requested','returned')
      ) then 'pool' end;
    if target is null then raise exception 'RECORD_CHANGED'; end if;
    if act='clean' then
      update sanad_private.loans set status='complete',history=history||jsonb_build_object('complete',now())
        where chair_id=cid and status='returned';
    end if;
  end if;
  if target is not null then update sanad_private.chairs set state=target where id=cid; end if;
  insert into sanad_private.events(chair_id,event,actor) values(cid,act,me);
  return jsonb_build_object('reference',refno,'id',cid);
end;
$$;

-- The only exposed functions are narrowly scoped invoker wrappers.
create function public.sanad_snapshot(p_desk boolean default false) returns jsonb
language sql stable security invoker set search_path='' as $$
  select sanad_private.snapshot(p_desk);
$$;
create function public.sanad_change(p_action text, p_data jsonb) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select sanad_private.change(p_action,p_data);
$$;

revoke execute on all functions in schema sanad_private from public,anon,authenticated;
revoke execute on function public.sanad_snapshot(boolean),public.sanad_change(text,jsonb) from public,anon,authenticated;
grant execute on function sanad_private.snapshot(boolean),public.sanad_snapshot(boolean) to anon,authenticated;
grant execute on function sanad_private.change(text,jsonb),public.sanad_change(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
