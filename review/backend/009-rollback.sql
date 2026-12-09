-- Prelaunch only; abort if any experience data exists.
begin;
do $$begin if exists(select 1 from public.reviews where review_origin<>'legacy') or exists(select 1 from a2k_private.experience_submission_receipts) then raise exception 'Experience data exists; stop rollback';end if;end$$;
drop function public.atk_intake_experience_v1(jsonb,uuid,uuid,text);
drop table a2k_private.experience_submission_receipts;
revoke select,insert on a2k_private.review_experiences,a2k_private.experience_rating_answers from service_role;
commit;
