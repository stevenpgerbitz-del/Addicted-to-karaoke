-- Applied to Supabase as atk_public_venue_favorite_count. Keep original favorite rows private.
create schema if not exists atk_favorite_private;
revoke all on schema atk_favorite_private from public;
grant usage on schema atk_favorite_private to anon, authenticated;
create or replace function atk_favorite_private.venue_count(p_venue_id uuid)
returns bigint language sql stable security definer set search_path = ''
as $$
  select case when exists(select 1 from public.venues v where v.id=p_venue_id and v.published is true and v.publication_status='published')
  then (select count(*) from public.venue_favorites f where f.venue_id=p_venue_id)
  else null end;
$$;
revoke all on function atk_favorite_private.venue_count(uuid) from public, anon, authenticated;
grant execute on function atk_favorite_private.venue_count(uuid) to anon, authenticated;
create or replace function public.atk_public_venue_favorite_count(p_venue_id uuid)
returns bigint language sql stable security invoker set search_path = ''
as $$ select atk_favorite_private.venue_count(p_venue_id); $$;
revoke all on function public.atk_public_venue_favorite_count(uuid) from public, anon, authenticated;
grant execute on function public.atk_public_venue_favorite_count(uuid) to anon, authenticated;
create index if not exists venue_favorites_venue_id_idx on public.venue_favorites(venue_id);
