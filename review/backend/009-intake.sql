-- Build 009: service-only, transactional review intake. No browser access.
create table a2k_private.experience_submission_receipts (
 request_id uuid primary key,
 review_id uuid not null unique references public.reviews(id) on delete cascade,
 actor_hash text not null check(actor_hash ~ '^[0-9a-f]{64}$'),
 payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
 submitted_at timestamptz not null default now()
);
alter table a2k_private.experience_submission_receipts enable row level security;
revoke all on a2k_private.experience_submission_receipts from public,anon,authenticated,service_role;
grant select,insert on a2k_private.experience_submission_receipts,a2k_private.review_experiences,a2k_private.experience_rating_answers to service_role;
create index experience_submission_actor_time on a2k_private.experience_submission_receipts(actor_hash,submitted_at desc);
create function public.atk_intake_experience_v1(p_request jsonb,p_request_id uuid,p_member_id uuid,p_guest_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_venue uuid; v_date date; v_host text; v_role text; v_comment text;
 v_actor text; v_payload text; v_name text; v_origin text; v_id uuid;
 v_receipt a2k_private.experience_submission_receipts%rowtype;
 v_control public.member_review_controls%rowtype;
 v_count integer;
begin
 -- Caller must be the trusted server after JWT and bot checks; not callable by browser roles.
 if p_request_id is null or jsonb_typeof(p_request) is distinct from 'object'
 or (select count(*) from jsonb_object_keys(p_request))<>7
 or not (p_request ?& array['version','venue_id','attended_on','reported_host','experience_role','ratings','comment'])
 or p_request->'version' is distinct from '1'::jsonb
 or octet_length(p_request::text)>12000 then raise exception 'Invalid review format' using errcode='22023';end if;
 if jsonb_typeof(p_request->'venue_id') is distinct from 'string' or (p_request->>'venue_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid venue' using errcode='22023';end if;
 v_venue:=(p_request->>'venue_id')::uuid;
 if jsonb_typeof(p_request->'attended_on') is distinct from 'string' or (p_request->>'attended_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid visit date' using errcode='22023';end if;
 v_date:=(p_request->>'attended_on')::date;
 if v_date<date '1900-01-01' or v_date>(now() at time zone 'America/Chicago')::date then raise exception 'Invalid visit date' using errcode='22023';end if;
 if jsonb_typeof(p_request->'reported_host') not in ('string','null') or jsonb_typeof(p_request->'experience_role') not in ('string','null') or jsonb_typeof(p_request->'comment') is distinct from 'string' then raise exception 'Invalid review text' using errcode='22023';end if;
 v_host:=btrim(p_request->>'reported_host');v_role:=p_request->>'experience_role';v_comment:=btrim(p_request->>'comment');
 if (v_host is not null and char_length(v_host) not between 1 and 150) or (v_role is not null and v_role not in ('singer','spectator','both')) or char_length(v_comment)>1500 or (v_comment<>'' and char_length(v_comment)<10) then raise exception 'Invalid review text' using errcode='22023';end if;
 if jsonb_typeof(p_request->'ratings') is distinct from 'object' then raise exception 'Invalid ratings' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_request->'ratings') e where e.key not in ('atmosphere','staff_friendliness','menu_selection','food_taste','food_price','cleanliness','sound_quality','song_selection','rotation_fairness','host_engagement') or (e.value<>'null'::jsonb and (jsonb_typeof(e.value)<>'number' or e.value::text !~ '^[1-5]$'))) or not exists(select 1 from jsonb_each(p_request->'ratings') e where e.value<>'null'::jsonb) then raise exception 'Invalid ratings' using errcode='22023';end if;
 if p_member_id is null then
   if p_guest_hash is null or p_guest_hash !~ '^[0-9a-f]{64}$' then raise exception 'Guest verification required' using errcode='42501';end if;
   v_actor:=p_guest_hash;v_origin:='experience_guest';v_name:='Anonymous guest';
 else
   if p_guest_hash is not null then raise exception 'Invalid identity combination' using errcode='42501';end if;
   v_actor:=encode(sha256(convert_to('member:'||p_member_id::text,'UTF8')),'hex');v_origin:='experience_member';
   -- Serialize with the legacy review RPC.
   perform pg_advisory_xact_lock(hashtextextended(p_member_id::text,42));
   if not exists(select 1 from public.account_verifications where user_id=p_member_id) then raise exception 'Verified membership required' using errcode='42501';end if;
   select * into v_control from public.member_review_controls where user_id=p_member_id;
   if v_control.mode='suspended' and (v_control.suspended_until is null or v_control.suspended_until>now()) then raise exception 'Review privileges suspended' using errcode='42501';end if;
   select nullif(btrim(stage_name),'') into v_name from public.member_profiles where user_id=p_member_id;
   if v_name is null then raise exception 'Complete your member profile' using errcode='42501';end if;
 end if;
 -- Both actor and request locks prevent concurrent duplicate/rate-limit races.
 perform pg_advisory_xact_lock(hashtextextended('review-actor:'||v_actor,93));
 perform pg_advisory_xact_lock(hashtextextended('review-request:'||p_request_id::text,94));
 v_payload:=encode(sha256(convert_to(jsonb_build_object('version',1,'venue_id',v_venue,'attended_on',v_date,'reported_host',v_host,'experience_role',v_role,'ratings',p_request->'ratings','comment',v_comment)::text,'UTF8')),'hex');
 select * into v_receipt from a2k_private.experience_submission_receipts where request_id=p_request_id;
 if found then
   if v_receipt.actor_hash<>v_actor or v_receipt.payload_hash<>v_payload then raise exception 'Request identifier conflict' using errcode='23505';end if;
   return jsonb_build_object('review_id',v_receipt.review_id,'status','received','replayed',true);
 end if;
 if not exists(select 1 from public.venues where id=v_venue and published and publication_status='published') then raise exception 'Venue unavailable' using errcode='22023';end if;
 if p_member_id is null then
   if (select count(*) from a2k_private.experience_submission_receipts where actor_hash=v_actor and submitted_at>now()-interval '1 hour')>=5 then raise exception 'Guest review limit reached' using errcode='P0001';end if;
   if exists(select 1 from a2k_private.experience_submission_receipts where actor_hash=v_actor and payload_hash=v_payload and submitted_at>now()-interval '24 hours') then raise exception 'Duplicate review' using errcode='23505';end if;
 else
   if exists(select 1 from public.reviews where reviewer_id=p_member_id and venue_id=v_venue and status in ('pending','approved')) then raise exception 'You already have an active review for this venue' using errcode='23505';end if;
   select count(*) into v_count from public.review_submission_events where user_id=p_member_id and submitted_at>now()-interval '1 hour';
   if v_count>=10 then raise exception 'Member review limit reached' using errcode='P0001';end if;
 end if;
 insert into public.reviews(venue_id,reviewer_id,display_name,comment,status,review_origin)
 values(v_venue,p_member_id,v_name,v_comment,'pending',v_origin) returning id into v_id;
 insert into a2k_private.review_experiences(review_id,attended_on,reported_host,experience_role) values(v_id,v_date,v_host,v_role);
 insert into a2k_private.experience_rating_answers(review_id,category,score)
 select v_id,e.key,case when e.value='null'::jsonb then null else (e.value::text)::smallint end from jsonb_each(p_request->'ratings') e;
 insert into a2k_private.experience_submission_receipts(request_id,review_id,actor_hash,payload_hash) values(p_request_id,v_id,v_actor,v_payload);
 if p_member_id is not null then insert into public.review_submission_events(user_id,venue_id) values(p_member_id,v_venue);end if;
 return jsonb_build_object('review_id',v_id,'status','received','replayed',false);
end $$;
revoke all on function public.atk_intake_experience_v1(jsonb,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.atk_intake_experience_v1(jsonb,uuid,uuid,text) to service_role;
comment on function public.atk_intake_experience_v1(jsonb,uuid,uuid,text) is 'Service-only transaction; caller must authenticate member or verify bot challenge and derive server HMAC guest hash. Not a public endpoint. All rows pending; publication blocked by Build 008 gate.';
