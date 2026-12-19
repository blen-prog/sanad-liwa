-- Supabase SQL Editor, after the migration and after adding at least one staff member.
-- All changes below roll back, even on success. No accounts are created or emailed.
begin;
do $$
begin
  if not exists (select 1 from sanad_private.staff) then
    raise exception 'Configure a staff account first';
  end if;
end;
$$;
select set_config('sanad_test.staff_id',(select user_id::text from sanad_private.staff limit 1),true);
select set_config('sanad_test.id','TEST-'||gen_random_uuid()::text,true);
insert into sanad_private.chairs(id,state) values(current_setting('sanad_test.id'),'ready');
set local role anon;
do $$
begin
  if public.sanad_snapshot(false)->'chairs' is null then raise exception 'No public records'; end if;
  begin
    perform public.sanad_snapshot(true);
    raise exception 'Public access to desk was incorrectly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sanad_change('book','{}');
    raise exception 'Unauthenticated write was incorrectly allowed';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
set local role authenticated;
do $$
declare
  first_user uuid:=gen_random_uuid();
  second_user uuid:=gen_random_uuid();
  operator_id uuid:=current_setting('sanad_test.staff_id')::uuid;
  cid text:=current_setting('sanad_test.id');
  booking jsonb:=jsonb_build_object('id',cid,'start',540,'end',780);
  refno text;
  offer_ref text;
  snap jsonb;
  new_chair text;
begin
  perform set_config('request.jwt.claim.sub',first_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',first_user,'is_anonymous',true,'role','authenticated')::text,true);
  begin
    perform 1 from sanad_private.loans;
    raise exception 'Direct table access was incorrectly allowed';
  exception when insufficient_privilege then null; end;
  refno := public.sanad_change('book',booking)->>'reference';
  offer_ref := public.sanad_change('donate',jsonb_build_object('model','Test chair','condition','Good'))->>'reference';
  snap := public.sanad_snapshot(false);
  if not (snap->'loans' @> jsonb_build_array(jsonb_build_object('reference',refno))) then
    raise exception 'Booking not visible to its owner';
  end if;
  perform set_config('request.jwt.claim.sub',second_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',second_user,'is_anonymous',true,'role','authenticated')::text,true);
  snap := public.sanad_snapshot(false);
  if position(refno in snap::text)>0 or position(offer_ref in snap::text)>0 then
    raise exception 'Cross-visitor privacy failure';
  end if;
  begin
    perform public.sanad_change('book',booking||'{"start":555}'::jsonb);
    raise exception 'Overlap incorrectly allowed';
  exception when raise_exception then if sqlerrm<>'NOT_AVAILABLE' then raise; end if; end;
  begin
    perform public.sanad_change('cancelled',jsonb_build_object('reference',refno,'before','reserved'));
    raise exception 'Cross-visitor cancellation allowed';
  exception when raise_exception then if sqlerrm<>'RECORD_CHANGED' then raise; end if; end;
  begin
    perform public.sanad_change('collected',jsonb_build_object('reference',refno,'before','reserved'));
    raise exception 'Nonstaff checkout allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',operator_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operator_id,'is_anonymous',false,'role','authenticated')::text,true);
  perform public.sanad_snapshot(true);
  new_chair := public.sanad_change('review',jsonb_build_object('reference',offer_ref,'before','Pending review','decision','Accepted for inspection'))->>'id';
  if not (public.sanad_snapshot(true)->'chairs' @> jsonb_build_array(jsonb_build_object('id',new_chair,'state','inspect'))) then
    raise exception 'Offer was not placed on inspection hold';
  end if;
  begin
    perform public.sanad_change('pool',jsonb_build_object('id',cid,'before','ready'));
    raise exception 'Reserved transfer allowed';
  exception when raise_exception then if sqlerrm<>'RECORD_CHANGED' then raise; end if; end;
  perform public.sanad_change('collected',jsonb_build_object('reference',refno,'before','reserved'));
  perform public.sanad_change('returned',jsonb_build_object('reference',refno,'before','collected'));
  begin
    perform public.sanad_change('clean',jsonb_build_object('id',cid,'before','inspect'));
    raise exception 'Inspection bypass allowed';
  exception when raise_exception then if sqlerrm<>'RECORD_CHANGED' then raise; end if; end;
  perform public.sanad_change('fail',jsonb_build_object('id',cid,'before','inspect'));
  perform public.sanad_change('repair',jsonb_build_object('id',cid,'before','repair'));
  perform public.sanad_change('pass',jsonb_build_object('id',cid,'before','inspect'));
  begin
    perform public.sanad_change('book',booking);
    raise exception 'Booking before sanitization allowed';
  exception when raise_exception then if sqlerrm<>'NOT_AVAILABLE' then raise; end if; end;
  perform public.sanad_change('clean',jsonb_build_object('id',cid,'before','clean'));
  perform public.sanad_change('pool',jsonb_build_object('id',cid,'before','ready'));
  if not (public.sanad_snapshot(false)->'chairs' @> jsonb_build_array(jsonb_build_object('id',cid,'state','pool'))) then
    raise exception 'Transfer did not complete';
  end if;
end;
$$;
reset role;
select 'SANAD checks passed. Temporary data will roll back.' as result;
rollback;
