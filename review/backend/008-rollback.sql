-- Only before any experience data exists. Never run after launch without a migration/backup plan.
begin;
do $$begin if exists(select 1 from public.reviews where review_origin<>'legacy') or exists(select 1 from a2k_private.review_experiences) or exists(select 1 from a2k_private.experience_rating_answers) then raise exception 'Experience data exists; stop rollback';end if;end$$;
drop trigger guard_experience_review_launch on public.reviews;
drop function a2k_private.guard_experience_review_launch();
drop table a2k_private.experience_rating_answers;
drop table a2k_private.review_experiences;
alter table public.reviews drop constraint reviews_guest_has_no_member, drop constraint reviews_origin_valid, drop column review_origin;
commit;
