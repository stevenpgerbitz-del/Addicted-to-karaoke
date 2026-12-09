-- STAGED Build 008 backend proposal; not applied to production.
-- Event confirmation evidence belongs to the event UUID, not a weekly venue rule.
alter table public.karaoke_special_events
  add column event_verification jsonb not null default '[]'::jsonb
  check (jsonb_typeof(event_verification) = 'array');

create function a2k_private.guard_event_verification()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare rec jsonb;
begin
  if TG_OP = 'INSERT' then
    if current_user not in ('postgres','service_role') and new.event_verification <> '[]'::jsonb then
      raise exception 'Event confirmation is managed by the trusted backend' using errcode='42501';
    end if;
  else
    if current_user not in ('postgres','service_role') and new.event_verification is distinct from old.event_verification then
      raise exception 'Event confirmation is managed by the trusted backend' using errcode='42501';
    end if;
    if row(new.id,new.venue_id,new.title,new.start_at,new.end_at,new.timezone,new.host_name,
           new.status,new.description,new.source_note,new.source_url)
       is distinct from
       row(old.id,old.venue_id,old.title,old.start_at,old.end_at,old.timezone,old.host_name,
           old.status,old.description,old.source_note,old.source_url) then
      new.event_verification := '[]'::jsonb;
    end if;
  end if;
  if new.status <> 'published' then
    new.event_verification := '[]'::jsonb;
  end if;
  for rec in select value from pg_catalog.jsonb_array_elements(new.event_verification) loop
    if pg_catalog.jsonb_typeof(rec) <> 'object' then
      raise exception 'Invalid confirmation record';
    end if;
    if (rec - array['verified','source_type','confirmed_by_type','checked_at','scope','date']::text[]) <> '{}'::jsonb
       or rec->'verified' is distinct from 'true'::jsonb
       or coalesce(rec->>'source_type','') not in ('flyer','direct_reply','official_schedule','email')
       or rec->>'confirmed_by_type' is distinct from 'atk'
       or rec->>'scope' is distinct from 'occurrence'
       or rec->>'date' is distinct from ((new.start_at at time zone new.timezone)::date)::text
       or coalesce(rec->>'checked_at','') !~ '^\d{4}-\d{2}-\d{2}$'
       or (rec->>'checked_at')::date > (new.start_at at time zone new.timezone)::date then
      raise exception 'Invalid event confirmation metadata';
    end if;
  end loop;
  return new;
end $$;
revoke all on function a2k_private.guard_event_verification() from public, anon, authenticated;
create trigger a2k_guard_event_verification
before insert or update on public.karaoke_special_events
for each row execute function a2k_private.guard_event_verification();
-- Existing event grants/RLS remain unchanged. Client metadata writes are blocked
-- by the invoker trigger even for an authenticated platform administrator.
-- No new RPC, role or public private-evidence fields.
