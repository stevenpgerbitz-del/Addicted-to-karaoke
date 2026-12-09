CREATE OR REPLACE FUNCTION public.management_review_directory(p_search text DEFAULT ''::text, p_status text DEFAULT 'all'::text, p_sort text DEFAULT 'newest'::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_actor uuid:=(select auth.uid());
 v_role text;
 v_search text:=trim(coalesce(p_search,''));
 v_filter text:=lower(coalesce(p_status,'all'));
 v_sort text:=lower(coalesce(p_sort,'newest'));
 v_page integer:=greatest(1,least(1000,coalesce(p_page,1)));
 v_total integer;
 v_rows jsonb;
 v_stats jsonb;
BEGIN
 SELECT role INTO v_role FROM public.platform_roles WHERE user_id=v_actor;
 IF v_actor IS NULL OR coalesce(v_role,'member') NOT IN ('founder','super_admin','admin','moderator') THEN
  RAISE EXCEPTION 'Management access required to read reviews' USING errcode='42501';
 END IF;
 IF length(v_search)>120 THEN
  RAISE EXCEPTION 'Search must be 120 characters or fewer' USING errcode='22023';
 END IF;
 IF v_filter NOT IN ('all','pending','approved','reported','hidden','archived','rejected') THEN
  RAISE EXCEPTION 'Invalid review filter' USING errcode='22023';
 END IF;
 IF v_sort NOT IN ('newest','oldest','rating_high','rating_low') THEN
  RAISE EXCEPTION 'Invalid review sort order' USING errcode='22023';
 END IF;

 SELECT jsonb_build_object(
  'all',count(*),
  'pending',count(*) filter (where r.status='pending'),
  'approved',count(*) filter (where r.status='approved'),
  'reported',count(*) filter (where r.status='approved' and exists
   (select 1 from public.review_reports rep where rep.review_id=r.id and rep.status='pending')),
  'hidden',count(*) filter (where r.status='hidden'),
  'archived',count(*) filter (where r.status='archived'),
  'rejected',count(*) filter (where r.status='rejected')
 ) INTO v_stats FROM public.reviews r;

 SELECT count(*) INTO v_total
 FROM public.reviews r
 LEFT JOIN public.venues v ON v.id=r.venue_id
 LEFT JOIN public.member_profiles m ON m.user_id=r.reviewer_id
 WHERE (v_filter='all' OR r.status=v_filter OR
   (v_filter='reported' AND r.status='approved' AND exists
     (select 1 from public.review_reports rep where rep.review_id=r.id and rep.status='pending')))
 AND (v_search='' OR r.display_name ilike '%'||v_search||'%'
   OR coalesce(m.stage_name,'') ilike '%'||v_search||'%'
   OR coalesce(v.name,'') ilike '%'||v_search||'%'
   OR coalesce(v.city,'') ilike '%'||v_search||'%'
   OR coalesce(r.comment,'') ilike '%'||v_search||'%'
   OR r.id::text ilike '%'||v_search||'%');

 SELECT coalesce(jsonb_agg(to_jsonb(row_data) ORDER BY row_data.ordinal),'[]'::jsonb)
 INTO v_rows FROM (
  SELECT row_number() over() AS ordinal, page.*
  FROM (
   SELECT
     r.id,r.reviewer_id,r.venue_id,r.status,r.created_at,r.review_origin,
     ex.attended_on,ex.reported_host,ex.experience_role,
     round(exrate.venue_average::numeric,1) AS venue_average,
     round(exrate.host_average::numeric,1) AS host_average,
     (r.review_origin='legacy') AS publication_ready,
     coalesce(nullif(trim(m.stage_name),''),r.display_name,'Member') AS reviewer_name,
     coalesce(v.name,'Deleted venue') AS venue_name,
     coalesce(v.city,'') AS venue_city,coalesce(v.state,'') AS venue_state,
     coalesce(r.comment,'') AS comment,
     (v_role='founder' OR (r.reviewer_id IS DISTINCT FROM v_actor AND NOT EXISTS
       (SELECT 1 FROM public.platform_roles reviewer_role
        WHERE reviewer_role.user_id=r.reviewer_id AND reviewer_role.role='founder'))) AS can_moderate,
     (CASE
       WHEN v_role='founder' THEN NULL
       WHEN r.reviewer_id=v_actor THEN 'You cannot moderate your own review.'
       WHEN EXISTS(SELECT 1 FROM public.platform_roles reviewer_role
         WHERE reviewer_role.user_id=r.reviewer_id AND reviewer_role.role='founder')
        THEN 'Only the Founder can moderate Founder reviews.'
       ELSE NULL
     END) AS moderation_restriction,
     round((case when r.review_origin='legacy' then rate.average_score else exrate.venue_average end)::numeric,1) AS average_score,
     case when r.review_origin='legacy' then coalesce(rate.category_scores,'{}'::jsonb) else coalesce(exrate.category_scores,'{}'::jsonb) end AS ratings,
     coalesce(reps.pending_reports,0) AS pending_reports,
     coalesce(reps.report_history,0) AS report_history
   FROM public.reviews r
   LEFT JOIN public.venues v ON v.id=r.venue_id
   LEFT JOIN public.member_profiles m ON m.user_id=r.reviewer_id
   LEFT JOIN LATERAL (
    SELECT avg(score) AS average_score,
      jsonb_object_agg(category,score) FILTER (where score is not null) AS category_scores
    FROM public.review_ratings rr WHERE rr.review_id=r.id
   ) rate ON true
   LEFT JOIN a2k_private.review_experiences ex ON ex.review_id=r.id
   LEFT JOIN LATERAL (
     SELECT avg(score) filter(where rating_scope='venue') AS venue_average,
       avg(score) filter(where rating_scope='host') AS host_average,
       jsonb_object_agg(category,score) AS category_scores
     FROM a2k_private.experience_rating_answers a WHERE a.review_id=r.id
   ) exrate ON true
   LEFT JOIN LATERAL (
    SELECT count(*) FILTER (where status='pending') AS pending_reports,
      count(*) AS report_history
    FROM public.review_reports rep WHERE rep.review_id=r.id
   ) reps ON true
   WHERE (v_filter='all' OR r.status=v_filter OR
     (v_filter='reported' AND r.status='approved' AND coalesce(reps.pending_reports,0)>0))
   AND (v_search='' OR r.display_name ilike '%'||v_search||'%'
     OR coalesce(m.stage_name,'') ilike '%'||v_search||'%'
     OR coalesce(v.name,'') ilike '%'||v_search||'%'
     OR coalesce(v.city,'') ilike '%'||v_search||'%'
     OR coalesce(r.comment,'') ilike '%'||v_search||'%'
     OR r.id::text ilike '%'||v_search||'%')
   ORDER BY
    case when v_sort='newest' then r.created_at end DESC NULLS LAST,
    case when v_sort='oldest' then r.created_at end ASC NULLS LAST,
    case when v_sort='rating_high' then case when r.review_origin='legacy' then rate.average_score else exrate.venue_average end end DESC NULLS LAST,
    case when v_sort='rating_low' then case when r.review_origin='legacy' then rate.average_score else exrate.venue_average end end ASC NULLS LAST,
    r.created_at DESC,r.id
   LIMIT 15 OFFSET (v_page-1)*15
  ) page
 ) row_data;

 RETURN jsonb_build_object(
 'rows',v_rows,'total',v_total,'page',v_page,'page_size',15,
 'stats',v_stats,'role',v_role,
 'can_restore',v_role IN ('founder','super_admin','admin'));
END;
$function$;
