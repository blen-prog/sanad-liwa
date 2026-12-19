-- SQL Editor only. Simulates JWT claims inside one transaction.
-- Requires an anonymous Auth user created by a visitor session.
-- Temporary staff membership and all test records are rolled back.
begin;
do $$
declare
  operator_id uuid;
  visitor_id uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  cid text:='TEST-'||gen_random_uuid()::text;
  refno text; offer_ref text; new_id text; snap jsonb;
begin
  select id into strict operator_id from auth.users where is_anonymous is true limit 1;
  insert into sanad_private.staff(user_id) values(operator_id) on conflict do nothing;
  insert into sanad_private.chairs(id,state) values(cid,'ready');
  perform set_config('request.jwt.claim.sub',visitor_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitor_id,'is_anonymous',true,'role','authenticated')::text,true);
  refno:=public.sanad_change('book',jsonb_build_object('id',cid,'start',540,'end',780))->>'reference';
  offer_ref:=public.sanad_change('donate',jsonb_build_object('model','Test chair','condition','Good'))->>'reference';
  perform set_config('request.jwt.claim.sub',other_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_id,'is_anonymous',true,'role','authenticated')::text,true);
  snap:=public.sanad_snapshot(false);
  if position(refno in snap::text)>0 or position(offer_ref in snap::text)>0 then raise exception 'PRIVACY_FAILURE'; end if;
  begin perform public.sanad_change('book',jsonb_build_object('id',cid,'start',555,'end',600));
    raise exception 'OVERLAP_ALLOWED';
  exception when raise_exception then if sqlerrm<>'NOT_AVAILABLE' then raise; end if; end;
  begin perform public.sanad_snapshot(true); raise exception 'DESK_ALLOWED';
  exception when insufficient_privilege then null; end;
  begin perform public.sanad_change('cancelled',jsonb_build_object('reference',refno,'before','reserved'));
    raise exception 'CANCEL_ALLOWED';
  exception when raise_exception then if sqlerrm<>'RECORD_CHANGED' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',operator_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operator_id,'is_anonymous',false,'role','authenticated')::text,true);
  perform public.sanad_snapshot(true);
  new_id:=public.sanad_change('review',jsonb_build_object('reference',offer_ref,'before','Pending review','decision','Accepted for inspection'))->>'id';
  perform public.sanad_change('collected',jsonb_build_object('reference',refno,'before','reserved'));
  perform public.sanad_change('returned',jsonb_build_object('reference',refno,'before','collected'));
  begin perform public.sanad_change('clean',jsonb_build_object('id',cid,'before','inspect'));
    raise exception 'BYPASS_ALLOWED';
  exception when raise_exception then if sqlerrm<>'RECORD_CHANGED' then raise; end if; end;
  perform public.sanad_change('fail',jsonb_build_object('id',cid,'before','inspect'));
  perform public.sanad_change('repair',jsonb_build_object('id',cid,'before','repair'));
  perform public.sanad_change('pass',jsonb_build_object('id',cid,'before','inspect'));
  begin perform public.sanad_change('book',jsonb_build_object('id',cid,'start',540,'end',780));
    raise exception 'BOOK_ALLOWED';
  exception when raise_exception then if sqlerrm<>'NOT_AVAILABLE' then raise; end if; end;
  perform public.sanad_change('clean',jsonb_build_object('id',cid,'before','clean'));
  perform public.sanad_change('pool',jsonb_build_object('id',cid,'before','ready'));
  if not (public.sanad_snapshot(true)->'chairs' @> jsonb_build_array(jsonb_build_object('id',cid,'state','pool'))) then raise exception 'POOL_FAILED'; end if;
end $$;
select 'Rollback integration checks passed' as result;
rollback;
