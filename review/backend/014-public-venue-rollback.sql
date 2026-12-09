-- Pre-publication only; restore frontend commits before running.
CREATE OR REPLACE FUNCTION public.venue_reviews_page(p_venue_id uuid, p_mic integer DEFAULT NULL::integer, p_sort text DEFAULT 'newest'::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
 v_result jsonb;
 v_sort text:=lower(coalesce(p_sort,'newest'));
 v_page integer:=greatest(1,least(coalesce(p_page,1),10000));
BEGIN
 IF p_venue_id IS NULL THEN
  RAISE EXCEPTION 'A venue is required' USING errcode='22023';
 END IF;
 IF p_mic IS NOT NULL AND (p_mic<1 OR p_mic>5) THEN
  RAISE EXCEPTION 'Select between 1 and 5 microphones' USING errcode='22023';
 END IF;
 IF v_sort NOT IN ('newest','oldest','highest','lowest') THEN
  RAISE EXCEPTION 'Invalid review sort' USING errcode='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.venues v WHERE v.id=p_venue_id AND v.published=true) THEN
  RETURN jsonb_build_object(
   'rows','[]'::jsonb,'total',0,'overall_total',0,'page',v_page,'page_size',10,
   'distribution',jsonb_build_object('1',0,'2',0,'3',0,'4',0,'5',0));
 END IF;
 WITH rated AS MATERIALIZED (
  SELECT r.id,r.venue_id,r.reviewer_id,r.display_name,r.comment,r.created_at,
   scores.average_score,scores.review_ratings,
   CASE WHEN scores.average_score IS NULL THEN NULL
    ELSE greatest(1,least(5,round(scores.average_score)::integer)) END AS mic_group
  FROM public.reviews r
  LEFT JOIN LATERAL (
   SELECT avg(rr.score)::numeric AS average_score,
    coalesce(jsonb_agg(jsonb_build_object('category',rr.category,'score',rr.score)
      ORDER BY rr.category) FILTER (WHERE rr.category IS NOT NULL),'[]'::jsonb) AS review_ratings
   FROM public.review_ratings rr WHERE rr.review_id=r.id
  ) scores ON true
  WHERE r.venue_id=p_venue_id AND r.status='approved'
 ),
 counts AS (
  SELECT count(*)::integer AS overall_total,
   count(*) FILTER(WHERE p_mic IS NULL OR mic_group=p_mic)::integer AS matching_total,
   jsonb_build_object(
    '1',count(*) FILTER(WHERE mic_group=1),
    '2',count(*) FILTER(WHERE mic_group=2),
    '3',count(*) FILTER(WHERE mic_group=3),
    '4',count(*) FILTER(WHERE mic_group=4),
    '5',count(*) FILTER(WHERE mic_group=5)
   ) AS distribution
  FROM rated
 ),
 page_rows AS (
  SELECT r.*
  FROM rated r
  WHERE p_mic IS NULL OR r.mic_group=p_mic
  ORDER BY
   CASE WHEN v_sort='newest' THEN r.created_at END DESC NULLS LAST,
   CASE WHEN v_sort='oldest' THEN r.created_at END ASC NULLS LAST,
   CASE WHEN v_sort='highest' THEN r.average_score END DESC NULLS LAST,
   CASE WHEN v_sort='lowest' THEN r.average_score END ASC NULLS LAST,
   r.created_at DESC,r.id
  LIMIT 10 OFFSET (v_page-1)*10
 )
 SELECT jsonb_build_object(
  'rows',coalesce((
    SELECT jsonb_agg(
     jsonb_build_object('id',q.id,'venue_id',q.venue_id,'reviewer_id',q.reviewer_id,
      'display_name',q.display_name,'comment',q.comment,'created_at',q.created_at,
      'review_ratings',q.review_ratings)
     ORDER BY q.ordinal)
    FROM (
      SELECT row_number() OVER (ORDER BY
       CASE WHEN v_sort='newest' THEN x.created_at END DESC NULLS LAST,
       CASE WHEN v_sort='oldest' THEN x.created_at END ASC NULLS LAST,
       CASE WHEN v_sort='highest' THEN x.average_score END DESC NULLS LAST,
       CASE WHEN v_sort='lowest' THEN x.average_score END ASC NULLS LAST,
       x.created_at DESC, x.id) AS ordinal, x.*
      FROM page_rows x
    ) q
   ),'[]'::jsonb),
  'total',counts.matching_total,
  'overall_total',counts.overall_total,
  'page',v_page,
  'page_size',10,
  'distribution',counts.distribution
 ) INTO v_result
 FROM counts;
 RETURN v_result;
END;
$function$;

drop function public.atk_public_venue_review_rows(uuid);
