create table public.listing_views (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key(user_id, listing_id)
);
create index listing_views_user_recent on public.listing_views(user_id, viewed_at desc);
create index listing_views_listing on public.listing_views(listing_id);

create table public.category_visits (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category public.listing_category not null,
  visit_bucket timestamptz not null,
  primary key(user_id, category, visit_bucket)
);

alter table public.listing_views enable row level security;
alter table public.category_visits enable row level security;
revoke all on public.listing_views, public.category_visits from anon, authenticated;
grant select on public.listing_views, public.category_visits to anon, authenticated;
create policy listing_views_read on public.listing_views for select to authenticated
  using (user_id = (select auth.uid()));
create policy category_visits_read on public.category_visits for select to authenticated
  using (user_id = (select auth.uid()));

create function public.record_listing_view(p_listing uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.listing_views as views(user_id, listing_id)
  select viewer.id, item.id
  from public.listings item
  cross join (select auth.uid() as id) viewer
  where item.id = p_listing and item.status <> 'closed' and item.owner_id <> viewer.id
  on conflict (user_id, listing_id) do update
    set viewed_at = greatest(views.viewed_at, excluded.viewed_at);
$$;

create function public.record_category_visit(p_category public.listing_category) returns void
language sql security definer set search_path = '' as $$
  insert into public.category_visits(user_id, category, visit_bucket)
  select viewer.id, p_category, date_bin(interval '30 minutes', now(), timestamptz '1970-01-01 00:00:00+00')
  from (select auth.uid() as id) viewer
  where viewer.id is not null and p_category is not null
  on conflict (user_id, category, visit_bucket) do nothing;
$$;

create function public.browse_listings(
  p_query text, p_category text, p_city text, p_sort text, p_offset integer,
  p_min_price numeric, p_max_price numeric, p_active_only boolean, p_with_photo boolean, p_guest_scores jsonb
) returns setof public.listings language sql stable security invoker set search_path = '' as $$
  with viewer as materialized (select auth.uid() as id),
  signals as (
    select item.category, 4 * least(count(*), 5) as points
    from public.favorites f join public.listings item on item.id = f.listing_id
    where p_sort = 'recommended' and f.user_id = (select id from viewer) and item.status <> 'closed'
    group by item.category
    union all
    select item.category, 2 * least(count(*), 8)
    from public.listing_views v join public.listings item on item.id = v.listing_id
    where p_sort = 'recommended' and v.user_id = (select id from viewer)
      and v.viewed_at >= now() - interval '30 days' and item.status <> 'closed'
    group by item.category
    union all
    select v.category, least(count(*), 8)
    from public.category_visits v
    where p_sort = 'recommended' and v.user_id = (select id from viewer)
      and v.visit_bucket >= now() - interval '30 days'
    group by v.category
    union all
    select category, case when weight ~ '^[0-9]{1,2}$' then least(weight::integer, 44) else 0 end
    from unnest(enum_range(null::public.listing_category)) as categories(category)
    cross join lateral (select p_guest_scores ->> category::text as weight) guest
    where p_sort = 'recommended' and (select id from viewer) is null
  ),
  scores as (select category, sum(points) as total from signals group by category)
  select item.*
  from public.listings item
  left join scores on scores.category = item.category
  where item.status <> 'closed'
    and (not p_active_only or item.status = 'active')
    and (not p_with_photo or cardinality(item.images) > 0)
    and (p_min_price is null or item.price >= p_min_price)
    and (p_max_price is null or item.price <= p_max_price)
    and (p_category = '' or item.category::text = p_category)
    and (p_city = '' or strpos(replace(lower(item.location), 'ё', 'е'), replace(lower(p_city), 'ё', 'е')) > 0)
    and not exists (
      select 1 from regexp_split_to_table(replace(lower(btrim(p_query)), 'ё', 'е'), '[[:space:]]+') as words(word)
      where word <> '' and strpos(replace(lower(concat_ws(' ', item.title, item.description, item.location,
        case item.category when 'clothing' then 'Одежда' when 'electronics' then 'Техника'
          when 'home' then 'Дом и интерьер' when 'sport' then 'Спорт' when 'hobbies' then 'Хобби'
          when 'kids' then 'Детское' else 'Другое' end)), 'ё', 'е'), word) = 0
    )
  order by case when p_sort = 'cheap' then item.price end asc,
    case when p_sort = 'expensive' then item.price end desc,
    case when p_sort = 'recommended' then item.status = 'active' end desc,
    case when p_sort = 'recommended' then coalesce(scores.total, 0) end desc,
    item.created_at desc, item.id
  offset greatest(p_offset, 0) limit 25;
$$;

revoke all on function public.record_listing_view(uuid), public.record_category_visit(public.listing_category),
  public.browse_listings(text, text, text, text, integer, numeric, numeric, boolean, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_listing_view(uuid), public.record_category_visit(public.listing_category) to authenticated;
grant execute on function public.browse_listings(text, text, text, text, integer, numeric, numeric, boolean, boolean, jsonb)
  to anon, authenticated;
