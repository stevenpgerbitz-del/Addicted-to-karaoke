-- Build 016: member intake, service-only, all reviews pending.
create function public.atk_submit_member_v1(p_request jsonb,p_request_id uuid,p_member_id uuid,p_token_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.member_review_controls%rowtype; strikes integer; days integer; until_at timestamptz; resume text;
begin
 if p_member_id is null or p_request_id is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'Verification required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_member_id::text,42));
 select * into c from public.member_review_controls where user_id=p_member_id;
 if c.mode='suspended' and (c.suspended_until is null or c.suspended_until>now()) then return jsonb_build_object('status','suspended');end if;
 insert into a2k_private.review_pilot_tokens(token_hash) values(p_token_hash);
 begin
 return public.atk_intake_experience_v1(p_request,p_request_id,p_member_id,null);
 exception when raise_exception then
 if SQLERRM <> 'Member review limit reached' then raise; end if;
 strikes:=coalesce(c.suspension_count,0)+1; days:=case when strikes=1 then 1 when strikes=2 then 3 else 7 end; until_at:=now()+make_interval(days=>days);
 resume:=case when c.mode='approval_required' or (c.mode='suspended' and c.resume_mode='approval_required') then 'approval_required' else 'allowed' end;
 insert into public.member_review_controls(user_id,mode,resume_mode,suspended_until,suspension_count,reason,updated_at,updated_by)
 values(p_member_id,'suspended',resume,until_at,strikes,'Automatic review rate limit reached',now(),null)
 on conflict(user_id) do update set mode='suspended',resume_mode=excluded.resume_mode,suspended_until=excluded.suspended_until,suspension_count=excluded.suspension_count,reason=excluded.reason,updated_at=excluded.updated_at,updated_by=null;
 insert into public.review_suspension_notices(user_id,suspended_until,suspension_days,reason,source) values(p_member_id,until_at,days,'Automatic review rate limit reached','automatic');
 return jsonb_build_object('status','suspended');
 end;
end $$;
revoke all on function public.atk_submit_member_v1(jsonb,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.atk_submit_member_v1(jsonb,uuid,uuid,text) to service_role;