begin;
set local role service_role;
do $test$
declare v uuid; req jsonb; rid uuid; k uuid:=gen_random_uuid(); g text:=repeat('a',64); r jsonb; n integer;
begin
 select id into v from public.venues where published and publication_status='published' order by id limit 1;
 req:=jsonb_build_object('version',1,'venue_id',v,'attended_on',(now() at time zone 'America/Chicago')::date,'reported_host','Unresolved host','experience_role','spectator','ratings',jsonb_build_object('atmosphere',5,'sound_quality',3,'food_price',null),'comment','Rollback intake fixture');
 r:=public.atk_intake_experience_v1(req,k,null,g);rid:=(r->>'review_id')::uuid;
 if r->>'status'<>'received' or (select status from public.reviews where id=rid)<>'pending' or (select review_origin from public.reviews where id=rid)<>'experience_guest' then raise exception 'Incorrect pending receipt';end if;
 if (select count(*) from a2k_private.experience_rating_answers where review_id=rid)<>3 or (select score from a2k_private.experience_rating_answers where review_id=rid and category='sound_quality')<>3 then raise exception 'Answers lost';end if;
 if (select resolved_host_user_id from a2k_private.review_experiences where review_id=rid) is not null then raise exception 'Host guessed';end if;
 r:=public.atk_intake_experience_v1(req,k,null,g);
 if (r->>'review_id')::uuid<>rid or r->>'replayed'<>'true' then raise exception 'Retry failed';end if;
 begin perform public.atk_intake_experience_v1(req||jsonb_build_object('comment','Different comment'),k,null,g);raise exception 'Conflict accepted';exception when unique_violation then null;end;
 begin perform public.atk_intake_experience_v1(req,k,null,repeat('b',64));raise exception 'Actor conflict accepted';exception when unique_violation then null;end;
 begin perform public.atk_intake_experience_v1(req,gen_random_uuid(),null,g);raise exception 'Duplicate accepted';exception when unique_violation then null;end;
 begin perform public.atk_intake_experience_v1(req||'{"status":"approved"}'::jsonb,gen_random_uuid(),null,g);raise exception 'Extra field accepted';exception when invalid_parameter_value then null;end;
 begin perform public.atk_intake_experience_v1(req||'{"ratings":{"atmosphere":6}}'::jsonb,gen_random_uuid(),null,g);raise exception 'Invalid score accepted';exception when invalid_parameter_value then null;end;
 begin perform public.atk_intake_experience_v1(req||'{"ratings":{"atmosphere":null}}'::jsonb,gen_random_uuid(),null,g);raise exception 'All NA accepted';exception when invalid_parameter_value then null;end;
 begin perform public.atk_intake_experience_v1(req,gen_random_uuid(),null,null);raise exception 'Unverified guest accepted';exception when insufficient_privilege then null;end;
 begin perform public.atk_intake_experience_v1(req,gen_random_uuid(),gen_random_uuid(),null);raise exception 'Unverified member accepted';exception when insufficient_privilege then null;end;
 for n in 2..5 loop perform public.atk_intake_experience_v1(req||jsonb_build_object('comment','Rollback rate fixture '||n),gen_random_uuid(),null,g);end loop;
 begin perform public.atk_intake_experience_v1(req||'{"comment":"Rollback sixth attempt"}'::jsonb,gen_random_uuid(),null,g);raise exception 'Rate limit accepted';exception when raise_exception then if sqlerrm<>'Guest review limit reached' then raise;end if;end;
 if exists(select 1 from public.review_ratings where review_id=rid) then raise exception 'Legacy rating polluted';end if;
 if has_function_privilege('anon','public.atk_intake_experience_v1(jsonb,uuid,uuid,text)','EXECUTE') or has_function_privilege('authenticated','public.atk_intake_experience_v1(jsonb,uuid,uuid,text)','EXECUTE') or not has_function_privilege('service_role','public.atk_intake_experience_v1(jsonb,uuid,uuid,text)','EXECUTE') then raise exception 'Incorrect function grants';end if;
end $test$;
rollback;
