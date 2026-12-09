-- Reproducible rollback-only scope and visibility check.
begin;
do $test$
declare v uuid; rid uuid; req jsonb; result jsonb; rec record;
begin
 select id into v from public.venues where published and publication_status='published' order by id limit 1;
 req:=jsonb_build_object('version',1,'venue_id',v,'attended_on',(now() at time zone 'America/Chicago')::date,'reported_host','Private host fixture','experience_role','both','ratings',jsonb_build_object('atmosphere',5,'sound_quality',1,'food_price',null),'comment','Rollback projection fixture');
 result:=public.atk_intake_experience_v1(req,gen_random_uuid(),null,encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'));rid:=(result->>'review_id')::uuid;
 if exists(select 1 from public.atk_public_venue_review_rows(v) where id=rid) then raise exception 'Pending leaked';end if;
 execute 'alter table public.reviews disable trigger guard_experience_review_launch';
 update public.reviews set status='approved' where id=rid;
 execute 'alter table public.reviews enable trigger guard_experience_review_launch';
 select * into rec from public.atk_public_venue_review_rows(v) where id=rid;
 if rec.average_score is distinct from 5::numeric or rec.review_origin is distinct from 'experience_guest' or rec.reviewer_id is not null or jsonb_array_length(rec.review_ratings)<>2 or rec.review_ratings @> '[{"category":"sound_quality"}]'::jsonb then raise exception 'Scope leak or bad average';end if;
 execute 'set local role anon';
 if not exists(select 1 from public.atk_public_venue_review_rows(v) where id=rid and average_score=5) then raise exception 'Anonymous projection failed';end if;
 result:=public.venue_reviews_page(v,5,'newest',1);
 if not exists(select 1 from jsonb_array_elements(result->'rows') a where a->>'id'=rid::text and a->>'review_origin'='experience_guest') then raise exception 'Pagination missing new row';end if;
 execute 'reset role';
 update public.reviews set status='hidden' where id=rid;
 if exists(select 1 from public.atk_public_venue_review_rows(v) where id=rid) then raise exception 'Hidden leaked';end if;
end $test$;
rollback;
