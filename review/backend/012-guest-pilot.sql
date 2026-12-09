-- Build 012: limited, one-use guest pilot; permanent public link still preview-only.
create table a2k_private.review_pilot_codes (
 code_hash text primary key check(code_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 used_request_id uuid
);
create table a2k_private.review_pilot_tokens (
 token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now()
);
alter table a2k_private.review_pilot_codes enable row level security;
alter table a2k_private.review_pilot_tokens enable row level security;
revoke all on a2k_private.review_pilot_codes,a2k_private.review_pilot_tokens from public,anon,authenticated,service_role;
grant select,update on a2k_private.review_pilot_codes to service_role;
grant insert on a2k_private.review_pilot_tokens to service_role;
create function public.atk_submit_guest_pilot_v1(p_request jsonb,p_request_id uuid,p_code_hash text,p_token_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_code a2k_private.review_pilot_codes%rowtype; v_result jsonb;
begin
 if p_request_id is null or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
   raise exception 'Pilot verification required' using errcode='42501';
 end if;
 select * into v_code from a2k_private.review_pilot_codes where code_hash=p_code_hash for update;
 if not found or v_code.expires_at<=now() or (v_code.used_request_id is not null and v_code.used_request_id<>p_request_id) then
   raise exception 'Pilot link expired or used' using errcode='42501';
 end if;
 -- Independent database uniqueness protects even if provider redemption is eventually consistent.
 insert into a2k_private.review_pilot_tokens(token_hash) values(p_token_hash);
 v_result:=public.atk_intake_experience_v1(p_request,p_request_id,null,p_code_hash);
 update a2k_private.review_pilot_codes set used_request_id=p_request_id where code_hash=p_code_hash;
 return v_result;
end $$;
revoke all on function public.atk_submit_guest_pilot_v1(jsonb,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.atk_submit_guest_pilot_v1(jsonb,uuid,text,text) to service_role;
comment on function public.atk_submit_guest_pilot_v1(jsonb,uuid,text,text) is 'Single-use pilot only. Trusted server verifies Turnstile before invoking; no public execute.';
-- No raw IP, raw token or raw code stored. Pilot/receipt security metadata expires.
select cron.schedule('atk-review-pilot-retention','17 * * * *',$job$
 delete from a2k_private.review_pilot_tokens where created_at<now()-interval '48 hours';
 delete from a2k_private.review_pilot_codes where expires_at<now();
 delete from a2k_private.experience_submission_receipts where submitted_at<now()-interval '48 hours';
$job$);
