-- Run only in a test transaction AFTER staged schema is installed.
-- Do not run on production without rollback. No actual event row needs to be modified.
begin;
create temporary table event_verification_fixture (like public.karaoke_special_events including defaults including constraints);
create trigger guard_test before insert or update on event_verification_fixture
for each row execute function a2k_private.guard_event_verification();
insert into event_verification_fixture (venue_id,title,start_at,end_at,timezone,status,event_verification)
values ('00000000-0000-0000-0000-000000000001','Fixture','2026-12-10 02:00+00',null,'America/Chicago','published',
'[{"verified":true,"source_type":"flyer","confirmed_by_type":"atk","checked_at":"2026-12-08","scope":"occurrence","date":"2026-12-09"}]');
do $$ begin
  if (select jsonb_array_length(event_verification) from event_verification_fixture) <> 1 then raise exception 'Valid event proof rejected'; end if;
  update event_verification_fixture set title='Changed';
  if (select event_verification from event_verification_fixture) <> '[]'::jsonb then raise exception 'Edit did not invalidate proof'; end if;
  update event_verification_fixture set event_verification='[{"verified":true,"source_type":"flyer","confirmed_by_type":"atk","checked_at":"2026-12-08","scope":"occurrence","date":"2026-12-09"}]';
  update event_verification_fixture set status='submitted';
  if (select event_verification from event_verification_fixture) <> '[]'::jsonb then raise exception 'Unpublish did not invalidate proof'; end if;
  update event_verification_fixture set status='published';
  if (select event_verification from event_verification_fixture) <> '[]'::jsonb then raise exception 'Republish resurrected proof'; end if;
end $$;
rollback;
