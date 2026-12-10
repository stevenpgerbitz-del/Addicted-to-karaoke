-- Applied migration visible_hosts_batch_build_048, 2026-12-10.
create function public.a2k_visible_hosts_for_venues(p_venue_ids uuid[])
returns table(venue_id uuid,day_of_week integer,start_at text,end_at text,host_user_id uuid,host_name text,avatar_path text,avatar_updated_at timestamptz)
language sql stable security invoker set search_path='' as $$
select ids.id,h.* from (select distinct id from unnest(p_venue_ids) as x(id) where cardinality(p_venue_ids)<=100) ids
cross join lateral a2k_profile_internal.visible_venue_hosts(ids.id) h;
$$;
revoke all on function public.a2k_visible_hosts_for_venues(uuid[]) from public,anon,authenticated;
grant execute on function public.a2k_visible_hosts_for_venues(uuid[]) to anon,authenticated;
