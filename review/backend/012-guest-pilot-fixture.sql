begin;
do $test$
declare v uuid; k uuid:=gen_random_uuid(); c text:=repeat('a',64); c2 text:=repeat('b',64); r jsonb; req jsonb; rid uuid;
begin
 select id into v from public.venues where published and publication_status='published' order by id limit 1;
 req:=jsonb_build_object('version',1,'venue_id',v,'attended_on',(now() at time zone 'America/Chicago')::date,'reported_host',null,'experience_role','spectator','ratings',jsonb_build_object('atmosphere',4,'sound_quality',5,'food_price',null),'comment','Rollback pilot fixture');
 insert into a2k_private.review_pilot_codes values(c,now()+interval '1 hour',null),(c2,now()+interval '1 hour',null);
 execute 'set local role service_role';
 r:=public.atk_submit_guest_pilot_v1(req,k,c,repeat('1',64));rid:=(r->>'review_id')::uuid;
 if r->>'status'<>'received' or (select status from public.reviews where id=rid)<>'pending' then raise exception 'Pilot save failed';end if;
 begin perform public.atk_submit_guest_pilot_v1(req,gen_random_uuid(),c,repeat('2',64));raise exception 'Code reusable';exception when insufficient_privilege then null;end;
 begin perform public.atk_submit_guest_pilot_v1(req,gen_random_uuid(),c2,repeat('1',64));raise exception 'Token reusable';exception when unique_violation then null;end;
 r:=public.atk_submit_guest_pilot_v1(req,k,c,repeat('3',64));
 if (r->>'review_id')::uuid<>rid or r->>'replayed'<>'true' then raise exception 'Retry failed';end if;
 begin perform public.atk_submit_guest_pilot_v1(req||'{"comment":"Changed fixture review"}'::jsonb,k,c,repeat('4',64));raise exception 'Changed request accepted';exception when unique_violation then null;end;
 begin perform public.atk_submit_guest_pilot_v1(req,gen_random_uuid(),repeat('c',64),repeat('5',64));raise exception 'Unknown code accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.atk_submit_guest_pilot_v1(jsonb,uuid,text,text)','execute') or has_function_privilege('authenticated','public.atk_submit_guest_pilot_v1(jsonb,uuid,text,text)','execute') then raise exception 'Public execute';end if;
 execute 'reset role';
 if (select count(*) from a2k_private.review_pilot_tokens)<>2 then raise exception 'Failed attempt token leaked';end if;
end $test$;
rollback;
