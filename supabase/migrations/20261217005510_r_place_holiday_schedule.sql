-- Four local start dates, not a change to the weekly rule or to verification.
alter table public.venues
  add column karaoke_cancelled_dates date[] not null default '{}'::date[],
  add constraint venues_karaoke_cancelled_dates_valid
    check (array_position(karaoke_cancelled_dates, null::date) is null);

comment on column public.venues.karaoke_cancelled_dates is
  'Local start dates on which recurring karaoke is canceled. Does not cancel independently published special events.';

do $seed$
declare
  venue_count integer;
begin
  update public.venues
     set karaoke_cancelled_dates = array[date '2026-12-22',date '2026-12-29',date '2027-01-05',date '2027-01-12']
   where slug = 'r-place-pub-and-pizza-kelley' and published and publication_status='published'
     and karaoke_schedule @> '[{"day":"Tuesday","start":"21:00","end":"01:00","hostName":"Enchanted Entertainment LLC"}]'::jsonb;
  get diagnostics venue_count = row_count;
  if venue_count <> 1 then
    raise exception 'R Place schedule changed; re-check the cancellation scope';
  end if;
end
$seed$;

CREATE OR REPLACE FUNCTION a2k_private.daily_karaoke_summary(p_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with candidates as (
 select v.id,v.city,v.state
 from public.venues v
 where v.published=true and v.publication_status='published' and coalesce(v.slug,'')<>''
 and (
   (v.special_events_only is not true and not (p_date = any(v.karaoke_cancelled_dates)) and exists(
     select 1 from jsonb_array_elements(case when jsonb_typeof(v.karaoke_schedule)='array' then v.karaoke_schedule else '[]'::jsonb end) s
     where lower(s->>'day')=lower(to_char(p_date,'FMDay')) and (s->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
   ))
   or exists(
     select 1 from public.kj_host_submissions k
     cross join lateral jsonb_array_elements(case when jsonb_typeof(k.sessions)='array' then k.sessions else '[]'::jsonb end) s
     where k.venue_id=v.id and k.status='approved' and k.request_kind='add'
       and not (p_date = any(v.karaoke_cancelled_dates))
       and s->>'day'=extract(dow from p_date)::int::text and (s->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
   )
   or exists(
     select 1 from public.karaoke_special_events e
     where e.venue_id=v.id and e.status='published' and (e.start_at at time zone
       case when exists(select 1 from pg_timezone_names z where z.name=e.timezone) then e.timezone else 'America/Chicago' end)::date=p_date
   )
 )
), states as (
 select state,count(*) as venues from candidates where coalesce(state,'')<>'' group by state
)
select jsonb_build_object('date',p_date,'venue_count',(select count(*) from candidates),
 'city_count',(select count(distinct (lower(btrim(city)),upper(btrim(state)))) from candidates where coalesce(btrim(city),'')<>'' and coalesce(btrim(state),'')<>''),
 'state_count',(select count(*) from states),
 'states',coalesce((select jsonb_agg(jsonb_build_object('state',state,'venues',venues) order by state) from states),'[]'::jsonb),
 'mode','preview','limitations','Counts distinct published venues with listed schedules; structured recurring cancellations are excluded; prose-only exceptions are not.')
$function$;

CREATE OR REPLACE FUNCTION a2k_private.facebook_lineup_preview(p_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with candidates as (
 select v.id,v.name,v.slug,initcap(btrim(v.city)) as city,v.state from public.venues v
 where v.published and v.publication_status='published' and coalesce(v.slug,'')<>'' and v.state in ('IA','NE','IN','IL','MN','WI','MI')
 and ((v.special_events_only is not true and not (p_date = any(v.karaoke_cancelled_dates)) and exists(
 select 1 from jsonb_array_elements(case when jsonb_typeof(v.karaoke_schedule)='array' then v.karaoke_schedule else '[]'::jsonb end) s
 where lower(s->>'day')=lower(to_char(p_date,'FMDay')) and s->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and (coalesce(s->>'end','') in ('','close') or (s->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and s->>'end'<>s->>'start'))))
 or exists(select 1 from public.karaoke_special_events e where e.venue_id=v.id and e.status='published'
 and (e.start_at at time zone 'America/Chicago')::date=p_date
 and coalesce(e.end_at,((e.start_at at time zone 'America/Chicago')::date+1)::timestamp at time zone 'America/Chicago')>now()))
), graphics as (
select c.id as venue_id,c.state,c.city,c.name,'weekly-'||s.ordinality::text as item_id,null::text as title,s.value->>'start' as start_time,s.value->>'end' as end_time
from candidates c join public.venues v on v.id=c.id
cross join lateral jsonb_array_elements(case when jsonb_typeof(v.karaoke_schedule)='array' then v.karaoke_schedule else '[]'::jsonb end) with ordinality s(value,ordinality)
where v.special_events_only is not true and not (p_date = any(v.karaoke_cancelled_dates)) and lower(s.value->>'day')=lower(to_char(p_date,'FMDay')) and s.value->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and (coalesce(s.value->>'end','') in ('','close') or (s.value->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and s.value->>'end'<>s.value->>'start'))
union all
select c.id,c.state,c.city,c.name,e.id::text,e.title,to_char(e.start_at at time zone coalesce(nullif(e.timezone,''),'America/Chicago'),'HH24:MI'),to_char(e.end_at at time zone coalesce(nullif(e.timezone,''),'America/Chicago'),'HH24:MI')
from candidates c join public.karaoke_special_events e on e.venue_id=c.id where e.status='published' and (e.start_at at time zone 'America/Chicago')::date=p_date and coalesce(e.end_at,((e.start_at at time zone 'America/Chicago')::date+1)::timestamp at time zone 'America/Chicago')>now()
), cities as (
 select state,city,string_agg('• '||name||chr(10)||case when slug ~ '^[a-zA-Z0-9_-]+$' then 'https://addictedtokaraoke.com/#venue/'||slug else 'https://addictedtokaraoke.com/#find/'||p_date::text end,chr(10) order by name,id) lines from candidates group by state,city
), states as (select state,string_agg(city||chr(10)||lines,chr(10)||chr(10) order by city) lines from cities group by state)
select jsonb_build_object('mode','preview','date',p_date,'count',(select count(*) from candidates),'venue_ids',coalesce((select jsonb_agg(id order by id) from candidates),'[]'::jsonb),'items',coalesce((select jsonb_agg(jsonb_build_object('id',item_id,'venue_id',venue_id,'state',state,'city',city,'name',name,'title',title,'start',start_time,'end',end_time) order by state,city,name,start_time,item_id) from graphics),'[]'::jsonb),'message',case when exists(select 1 from candidates) then
 '🎤 Tonight''s Karaoke Lineup — '||to_char(p_date,'FMDay, FMMonth FMDD')||chr(10)||(select count(*) from candidates)||' scheduled venues'||chr(10)||chr(10)||(select string_agg('📍 '||case state when 'IA' then 'IOWA' when 'IL' then 'ILLINOIS' when 'IN' then 'INDIANA' when 'MI' then 'MICHIGAN' when 'MN' then 'MINNESOTA' when 'NE' then 'NEBRASKA' when 'WI' then 'WISCONSIN' else state end||chr(10)||chr(10)||lines,chr(10)||chr(10)||'━━━━━━━━━━━━'||chr(10)||chr(10) order by state) from states)||chr(10)||chr(10)||'Find showtimes and details:'||chr(10)||'https://addictedtokaraoke.com/#find/'||p_date::text||chr(10)||chr(10)||'Built for singers, powered by KJs, and bringing the karaoke community together.' else '' end)
$function$;
