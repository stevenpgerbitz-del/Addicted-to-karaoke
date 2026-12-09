begin;
do $test$
declare f uuid; v uuid; rid uuid; result jsonb; rowdata jsonb; req jsonb;
begin
 select user_id into f from public.platform_roles where role='founder' limit 1;
 if f is null then raise exception 'Founder fixture unavailable';end if;
 select id into v from public.venues where published and publication_status='published' order by id limit 1;
 req:=jsonb_build_object('version',1,'venue_id',v,'attended_on',(now() at time zone 'America/Chicago')::date,'reported_host','Unresolved fixture host','experience_role','spectator','ratings',jsonb_build_object('atmosphere',5,'sound_quality',2,'food_price',null),'comment','Rollback management fixture');
 result:=public.atk_intake_experience_v1(req,gen_random_uuid(),null,repeat('f',64));rid:=(result->>'review_id')::uuid;
 perform set_config('request.jwt.claim.sub',f::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',f,'role','authenticated')::text,true);
 result:=public.management_review_directory(rid::text,'pending','newest',1);
 rowdata:=result->'rows'->0;
 if rowdata->>'review_origin' is distinct from 'experience_guest' or rowdata->>'reported_host' is distinct from 'Unresolved fixture host' or rowdata->>'experience_role' is distinct from 'spectator' or rowdata->>'venue_average' is null or (rowdata->>'venue_average')::numeric<>5 or (rowdata->>'host_average')::numeric<>2 or rowdata->'ratings'->'food_price' is distinct from 'null'::jsonb or rowdata->>'publication_ready' is distinct from 'false' then raise exception 'Staff details mismatch';end if;
 begin perform public.management_review_action(rid,'approve','');raise exception 'Approval bypass';exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 perform set_config('request.jwt.claims','{}',true);
 begin perform public.management_review_directory('','all','newest',1);raise exception 'Nonstaff read';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.management_review_directory(text,text,text,integer)','execute') then raise exception 'Anonymous execute grant';end if;
end $test$;
rollback;
