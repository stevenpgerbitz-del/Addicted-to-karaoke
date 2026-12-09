-- Run after foundation exists. Always rolls back.
begin;
do $test$
declare v uuid; rid uuid; before_count bigint; after_count bigint;
begin
 select count(*) into before_count from public.reviews;
 select id into v from public.venues where published=true and publication_status='published' order by id limit 1;
 if v is null then raise exception 'No published fixture venue';end if;
 insert into public.reviews(venue_id,reviewer_id,display_name,comment,status,review_origin)
 values(v,null,'Rollback fixture','Fixture never published','pending','experience_guest') returning id into rid;
 insert into a2k_private.review_experiences(review_id,attended_on,reported_host,experience_role)
 values(rid,current_date,'Unresolved host','spectator');
 insert into a2k_private.experience_rating_answers(review_id,category,score)
 values(rid,'atmosphere',5),(rid,'sound_quality',2),(rid,'food_price',null);
 if (select avg(score) from a2k_private.experience_rating_answers where review_id=rid and rating_scope='venue') is distinct from 5::numeric then raise exception 'venue separation failed';end if;
 if (select avg(score) from a2k_private.experience_rating_answers where review_id=rid and rating_scope='host') is distinct from 2::numeric then raise exception 'host separation failed';end if;
 if (select count(*) from a2k_private.experience_rating_answers where review_id=rid and score is null)<>1 then raise exception 'N/A lost';end if;
 begin insert into a2k_private.experience_rating_answers(review_id,category,score) values(rid,'kj_host',5);raise exception 'legacy key accepted'; exception when check_violation then null;end;
 begin insert into a2k_private.experience_rating_answers(review_id,category,score) values(rid,'food_taste',6);raise exception 'invalid score accepted'; exception when check_violation then null;end;
 begin insert into a2k_private.experience_rating_answers(review_id,category,score) values(rid,'atmosphere',3);raise exception 'duplicate accepted'; exception when unique_violation then null;end;
 begin update public.reviews set status='approved' where id=rid;raise exception 'publication allowed'; exception when check_violation then null;end;
 begin update public.reviews set review_origin='legacy' where id=rid;raise exception 'origin change allowed'; exception when check_violation then null;end;
 begin insert into public.reviews(venue_id,reviewer_id,display_name,status,review_origin) values(v,null,'Rollback fixture','pending','experience_member');raise exception 'member without identity accepted'; exception when check_violation then null;end;
 if exists(select 1 from pg_class where oid in ('a2k_private.review_experiences'::regclass,'a2k_private.experience_rating_answers'::regclass) and not relrowsecurity) then raise exception 'RLS missing';end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role']) r cross join unnest(array['a2k_private.review_experiences','a2k_private.experience_rating_answers']) t where has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE')) then raise exception 'Unexpected API grants';end if;
 if exists(select 1 from public.review_ratings where review_id=rid) then raise exception 'Legacy ratings polluted';end if;
 delete from public.reviews where id=rid;
 if exists(select 1 from a2k_private.review_experiences where review_id=rid) or exists(select 1 from a2k_private.experience_rating_answers where review_id=rid) then raise exception 'Cascade failed';end if;
 select count(*) into after_count from public.reviews;
 if before_count<>after_count then raise exception 'Fixture row leaked';end if;
end $test$;
rollback;
