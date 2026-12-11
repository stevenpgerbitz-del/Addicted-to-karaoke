-- Build 072 deployed definition snapshot. Anonymous review sessions are guests.
alter policy "profile read by visibility" on public.member_profiles using (((user_id = ( SELECT auth.uid() AS uid)) OR (profile_visibility = 'public'::text) OR ((profile_visibility = 'members'::text) AND ((( SELECT auth.uid() AS uid) IS NOT NULL) AND (COALESCE((( SELECT auth.jwt() AS jwt) ->> 'is_anonymous'::text), 'false'::text) <> 'true'::text)))));
alter policy "Member display preferences readable only with viewable profiles" on public.member_public_preferences using (((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM member_profiles p
  WHERE ((p.user_id = member_public_preferences.user_id) AND ((p.profile_visibility = 'public'::text) OR ((p.profile_visibility = 'members'::text) AND ((( SELECT auth.uid() AS uid) IS NOT NULL) AND (COALESCE((( SELECT auth.jwt() AS jwt) ->> 'is_anonymous'::text), 'false'::text) <> 'true'::text)))))))));

CREATE OR REPLACE FUNCTION a2k_profile_internal.directory_member_emblems(p_user_ids uuid[])
 RETURNS TABLE(user_id uuid, is_verified boolean, badge_codes text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT p.user_id,
       EXISTS(SELECT 1 FROM public.account_verifications v WHERE v.user_id=p.user_id) AS is_verified,
       ARRAY(
         SELECT a.badge_code
         FROM public.profile_badge_awards a
         JOIN public.profile_badge_types t ON t.code=a.badge_code
         WHERE a.user_id=p.user_id
           -- Existing approved illustrated badge set (no unillustrated membership markers)
           AND a.badge_code IN (
             'founder','founding_tester','community_supporter','verified_kj',
             'verified_venue_owner','super_admin','admin','moderator',
             'review_1','review_25','review_75','review_100',
             'song_1','song_25','song_75','song_100',
             'venue_1','venue_10','venue_25','venue_100',
             'favorite_1','favorite_5','favorite_10','favorite_25'
           )
         ORDER BY
           CASE
             WHEN a.badge_code IN (
               'founder','founding_tester','review_100','song_100','venue_100','favorite_25'
             ) THEN 5
             WHEN a.badge_code IN (
               'verified_kj','verified_venue_owner','community_supporter','super_admin',
               'review_75','song_75','venue_25','favorite_10'
             ) THEN 4
             WHEN a.badge_code IN (
               'admin','moderator','review_25','song_25','venue_10','favorite_5'
             ) THEN 3
             ELSE 2
           END DESC,
           -- Within each tier, badges held by fewer members rank higher.
           (SELECT COUNT(*) FROM public.profile_badge_awards other
            WHERE other.badge_code=a.badge_code) ASC,
           t.sort_order ASC,
           a.badge_code ASC
         LIMIT 4
       ) AS badge_codes
FROM public.member_profiles p
WHERE cardinality(coalesce(p_user_ids,ARRAY[]::uuid[])) BETWEEN 1 AND 200
  AND p.user_id=ANY(p_user_ids)
  AND (
    p.user_id=(SELECT auth.uid())
    OR (
      p.directory_visible=true
      AND (
        p.profile_visibility='public'
        OR (p.profile_visibility='members' AND ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'))
      )
    )
  )
LIMIT 200;
$function$
;

CREATE OR REPLACE FUNCTION a2k_profile_internal.visible_kj_schedule(p_user_id uuid)
 RETURNS TABLE(venue_id uuid, venue_name text, city text, state text, day text, start_time text, end_time text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select distinct v.id, v.name, v.city, v.state,
 (array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[(s.item->>'day')::int+1]::text,
 (s.item->>'start')::text,(s.item->>'end')::text
from public.member_profiles p
join public.kj_host_submissions h on h.user_id=p.user_id and h.status='approved'
join public.venues v on v.id=h.venue_id and v.published=true and v.publication_status='published'
cross join lateral jsonb_array_elements(
 case when jsonb_typeof(h.sessions)='array' then h.sessions else '[]'::jsonb end
) as s(item)
where p.user_id=p_user_id
 and 'kj'=any(p.karaoke_interests)
 and (p.user_id=(select auth.uid()) or
  (p.directory_visible and (p.profile_visibility='public' or
    (p.profile_visibility='members' and ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true')))))
 and (s.item->>'day') ~ '^[0-6]$'
 and (s.item->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and (s.item->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
order by 5,2,6;
$function$
;

CREATE OR REPLACE FUNCTION a2k_profile_internal.visible_member_number(p_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select lpad(n.member_number::text,6,'0')
from public.atk_membership_numbers n
join public.member_profiles p on p.user_id=n.user_id
where n.user_id=p_user_id and
(p.user_id=(select auth.uid()) or
 (p.directory_visible=true and (p.profile_visibility='public' or
  (p.profile_visibility='members' and ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true')))))
limit 1;
$function$
;

CREATE OR REPLACE FUNCTION public.a2k_public_member_location(p_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select d.location_text
 from public.member_setup_details d
 join public.member_profiles p on p.user_id=d.user_id
 join public.member_public_preferences pref on pref.user_id=d.user_id
 where d.user_id=p_user_id
   and pref.show_location=true
   and (p.profile_visibility='public' or
        (p.profile_visibility='members' and ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true')) or
        p.user_id=(select auth.uid()))
 limit 1;
$function$
;

CREATE OR REPLACE FUNCTION public.atk_public_kj_schedule_hosts(p_venue_id uuid)
 RETURNS TABLE(day_of_week integer, start_at text, end_at text, host_user_id uuid, host_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT
   (session.value->>'day')::integer,
   session.value->>'start',
   session.value->>'end',
   visible_profile.user_id,
   visible_profile.stage_name
 FROM public.venues venue
 INNER JOIN public.kj_host_submissions submission ON submission.venue_id=venue.id
 CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(submission.sessions) AS session(value)
 LEFT JOIN public.member_profiles visible_profile
   ON visible_profile.user_id=submission.user_id
   AND (
     visible_profile.profile_visibility='public'
     OR (visible_profile.profile_visibility='members' AND ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'))
     OR visible_profile.user_id=(SELECT auth.uid())
   )
 WHERE venue.id=p_venue_id
   AND venue.published=true
   AND venue.publication_status='published'
   AND submission.status='approved'
   AND submission.request_kind='add'
   AND pg_catalog.jsonb_typeof(session.value)='object'
   AND (session.value->>'day') ~ '^[0-6]$'
   AND (session.value->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
   AND (session.value->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
$function$
;

CREATE OR REPLACE FUNCTION public.review_author_card(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_member jsonb;
BEGIN
 IF p_user_id IS NULL THEN
  RETURN jsonb_build_object('visible',false);
 END IF;
 SELECT jsonb_build_object(
  'visible',true,
  'stage_name',mp.stage_name,
  'bio',coalesce(mp.bio,''),
  'avatar_path',mp.avatar_path,
  'interests',coalesce(to_jsonb(mp.karaoke_interests),'[]'::jsonb),
  'member_number',mn.member_number,
  'joined_at',u.created_at,
  'verified',EXISTS(
   SELECT 1 FROM public.account_verifications av WHERE av.user_id=mp.user_id),
  'founder',EXISTS(
   SELECT 1 FROM public.platform_roles pr WHERE pr.user_id=mp.user_id AND pr.role='founder'),
  'published_review_count',(
   SELECT count(*) FROM public.reviews rv
   WHERE rv.reviewer_id=mp.user_id AND rv.status='approved')
 ) INTO v_member
 FROM public.member_profiles mp
 JOIN auth.users u ON u.id=mp.user_id
 LEFT JOIN public.atk_membership_numbers mn ON mn.user_id=mp.user_id
 WHERE mp.user_id=p_user_id AND (
   mp.profile_visibility='public'
   OR (mp.profile_visibility='members' AND ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'))
   OR mp.user_id=(SELECT auth.uid())
 );
 RETURN coalesce(v_member,jsonb_build_object('visible',false));
END;
$function$
;
