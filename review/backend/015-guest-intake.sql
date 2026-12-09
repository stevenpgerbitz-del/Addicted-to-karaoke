-- Build 015: public guest intake, disabled until release. No IP collection.
create table a2k_private.review_guest_settings (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 hash_key text not null default (gen_random_uuid()::text||gen_random_uuid()::text),
 hourly_limit integer not null default 60 check(hourly_limit between 1 and 1000),
 daily_limit integer not null default 250 check(daily_limit between 1 and 10000)
);
insert into a2k_private.review_guest_settings default values;
alter table a2k_private.review_guest_settings enable row level security;
revoke all on a2k_private.review_guest_settings from public,anon,authenticated,service_role;
grant select on a2k_private.review_guest_settings to service_role;
create function public.atk_submit_guest_v1(p_request jsonb,p_request_id uuid,p_browser_id uuid,p_token_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg a2k_private.review_guest_settings%rowtype; actor text; existing boolean;
begin
 if p_request_id is null or p_browser_id is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
 raise exception 'Guest verification required' using errcode='42501'; end if;
 select * into cfg from a2k_private.review_guest_settings where singleton;
 if not found or not cfg.enabled then raise exception 'Guest intake disabled' using errcode='55000'; end if;
 actor:=encode(extensions.hmac('guest-browser-v1:'||p_browser_id::text,cfg.hash_key,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended('atk-public-guest-global',95));
 select exists(select 1 from a2k_private.experience_submission_receipts where request_id=p_request_id and actor_hash=actor) into existing;
 if not existing and ((select count(*) from a2k_private.experience_submission_receipts where submitted_at>now()-interval '1 hour')>=cfg.hourly_limit or
 (select count(*) from a2k_private.experience_submission_receipts where submitted_at>now()-interval '24 hours')>=cfg.daily_limit) then
 raise exception 'Review intake capacity reached' using errcode='P0001'; end if;
 insert into a2k_private.review_pilot_tokens(token_hash) values(p_token_hash);
 return public.atk_intake_experience_v1(p_request,p_request_id,null,actor);
end $$;
revoke all on function public.atk_submit_guest_v1(jsonb,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.atk_submit_guest_v1(jsonb,uuid,uuid,text) to service_role;
comment on function public.atk_submit_guest_v1(jsonb,uuid,uuid,text) is 'Guest intake after verified Turnstile; browser ID is resettable, not identity. Global caps and per-browser rate/dedup via intake. All pending. Shared token replay retention.';
