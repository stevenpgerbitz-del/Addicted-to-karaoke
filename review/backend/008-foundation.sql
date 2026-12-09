-- Review foundation: additive only. No intake endpoint or public reads.
alter table public.reviews add column review_origin text not null default 'legacy';
alter table public.reviews add constraint reviews_origin_valid check (review_origin in ('legacy','experience_guest','experience_member'));
alter table public.reviews add constraint reviews_guest_has_no_member check (review_origin <> 'experience_guest' or reviewer_id is null);

create table a2k_private.review_experiences (
 review_id uuid primary key references public.reviews(id) on delete cascade,
 attended_on date not null check (attended_on >= date '1900-01-01'),
 reported_host text check (reported_host is null or (reported_host = btrim(reported_host) and char_length(reported_host) between 1 and 150)),
 experience_role text check (experience_role in ('singer','spectator','both')),
 resolved_host_user_id uuid references public.kj_review_hosts(user_id) on delete set null,
 host_name_snapshot text,
 contract_version smallint not null default 1 check (contract_version=1),
 check (resolved_host_user_id is null or (host_name_snapshot is not null and char_length(btrim(host_name_snapshot)) between 1 and 150))
);
create table a2k_private.experience_rating_answers (
 review_id uuid not null references a2k_private.review_experiences(review_id) on delete cascade,
 category text not null check (category in ('atmosphere','staff_friendliness','menu_selection','food_taste','food_price','cleanliness','sound_quality','song_selection','rotation_fairness','host_engagement')),
 score smallint check (score between 1 and 5),
 rating_scope text generated always as (case when category in ('sound_quality','song_selection','rotation_fairness','host_engagement') then 'host' else 'venue' end) stored,
 primary key(review_id,category)
);
alter table a2k_private.review_experiences enable row level security;
alter table a2k_private.experience_rating_answers enable row level security;
revoke all on a2k_private.review_experiences,a2k_private.experience_rating_answers from public,anon,authenticated,service_role;
-- Intentionally no grants/policies for API roles. Future service intake will be a separately reviewed transaction.
create function a2k_private.guard_experience_review_launch() returns trigger
 language plpgsql security invoker set search_path = '' as $$
begin
 if TG_OP='UPDATE' and NEW.review_origin is distinct from OLD.review_origin then
   raise exception 'Review origin is immutable' using errcode='23514';
 end if;
 if NEW.review_origin<>'legacy' then
   if TG_OP='INSERT' then
     if NEW.status<>'pending' or (NEW.review_origin='experience_member' and NEW.reviewer_id is null) then
       raise exception 'New experiences require pending status and correct author type' using errcode='23514';
     end if;
   end if;
   if NEW.status='approved' then
     raise exception 'Experience review publication is not enabled yet' using errcode='23514';
   end if;
 end if;
 return NEW;
end $$;
revoke all on function a2k_private.guard_experience_review_launch() from public,anon,authenticated,service_role;
create trigger guard_experience_review_launch before insert or update on public.reviews for each row execute function a2k_private.guard_experience_review_launch();
comment on column public.reviews.review_origin is 'Legacy records retain legacy origin. Experience origin immutable; deleted member remains member-origin.';
comment on table a2k_private.review_experiences is 'Private one-to-one visit metadata. Host identity requires trusted attribution; no company ID until canonical company model exists.';
comment on table a2k_private.experience_rating_answers is 'Canonical version 1 answers. Null score means explicit N/A; no row means skipped. Scope is generated, never supplied by a client.';
