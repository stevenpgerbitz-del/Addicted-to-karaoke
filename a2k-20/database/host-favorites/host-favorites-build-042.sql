-- Build 042; applied migration host_favorites_build_042, 2026-12-10.
create table public.host_favorites (
 user_id uuid not null references auth.users(id) on delete cascade,
 host_user_id uuid not null references public.member_profiles(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_id,host_user_id)
);
create index host_favorites_host_idx on public.host_favorites(host_user_id);
alter table public.host_favorites enable row level security;
revoke all on public.host_favorites from public,anon,authenticated;
grant select,insert,delete on public.host_favorites to authenticated;
create policy host_favorites_own_read on public.host_favorites for select to authenticated using (user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true');
create policy host_favorites_own_insert on public.host_favorites for insert to authenticated with check (user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true' and exists(select 1 from public.member_profiles p where p.user_id=host_user_id and p.directory_visible is true and 'kj'=any(p.karaoke_interests) and p.profile_visibility in ('public','members')));
create policy host_favorites_own_delete on public.host_favorites for delete to authenticated using (user_id=(select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true');
create function atk_favorite_private.host_count(p_host_user_id uuid) returns bigint language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.member_profiles p where p.user_id=p_host_user_id and p.directory_visible is true and 'kj'=any(p.karaoke_interests) and (p.profile_visibility='public' or (p.profile_visibility='members' and (select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'))) then (select count(*) from public.host_favorites f where f.host_user_id=p_host_user_id) else null end;
$$;
revoke all on function atk_favorite_private.host_count(uuid) from public,anon,authenticated;
grant execute on function atk_favorite_private.host_count(uuid) to anon,authenticated;
create function public.atk_public_host_favorite_count(p_host_user_id uuid) returns bigint language sql stable security invoker set search_path='' as $$ select atk_favorite_private.host_count(p_host_user_id); $$;
revoke all on function public.atk_public_host_favorite_count(uuid) from public,anon,authenticated;
grant execute on function public.atk_public_host_favorite_count(uuid) to anon,authenticated;
