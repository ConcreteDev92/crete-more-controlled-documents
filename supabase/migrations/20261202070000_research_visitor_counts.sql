create table public.zw_research_daily_visits (
  visit_day date not null,
  visitor_id uuid not null,
  page text not null check (page in ('landing', 'participate')),
  views bigint not null default 1 check (views > 0),
  primary key (visit_day, visitor_id, page)
);

alter table public.zw_research_daily_visits enable row level security;
revoke all on public.zw_research_daily_visits from public, anon, authenticated;
grant select, insert, update on public.zw_research_daily_visits to service_role;

create function public.zw_record_research_visit(p_visitor uuid, p_page text)
returns void language sql set search_path = ''
as $$
  insert into public.zw_research_daily_visits (visit_day, visitor_id, page)
  values ((now() at time zone 'America/Chicago')::date, p_visitor, p_page)
  on conflict (visit_day, visitor_id, page)
  do update set views = zw_research_daily_visits.views + 1;
$$;

create function public.zw_research_visit_summary()
returns jsonb language sql stable set search_path = ''
as $$
  with calendar as (
    select (now() at time zone 'America/Chicago')::date as today
  ), overall as (
    select count(distinct visitor_id)::text as visitors,
           coalesce(sum(views),0)::text as views,
           count(distinct visitor_id) filter (where visit_day >= today - 29)::text as visitors_30,
           coalesce(sum(views) filter (where visit_day >= today - 29),0)::text as views_30,
           min(visit_day) as first_day
    from public.zw_research_daily_visits cross join calendar
  ), daily as (
    select visit_day as day, count(distinct visitor_id)::text as visitors, sum(views)::text as views
    from public.zw_research_daily_visits cross join calendar
    where visit_day >= today - 29
    group by visit_day
  ), pages as (
    select page, count(distinct visitor_id)::text as visitors, sum(views)::text as views
    from public.zw_research_daily_visits cross join calendar
    where visit_day >= today - 29
    group by page
  )
  select to_jsonb(overall) || jsonb_build_object(
    'daily',coalesce((select jsonb_agg(daily order by day desc) from daily),'[]'::jsonb),
    'pages',coalesce((select jsonb_agg(pages order by page) from pages),'[]'::jsonb)
  )
  from overall;
$$;

revoke all on function public.zw_record_research_visit(uuid,text) from public, anon, authenticated;
revoke all on function public.zw_research_visit_summary() from public, anon, authenticated;
grant execute on function public.zw_record_research_visit(uuid,text) to service_role;
grant execute on function public.zw_research_visit_summary() to service_role;
