create type public.listing_category as enum ('clothing', 'electronics', 'home', 'sport', 'hobbies', 'kids', 'other');
create type public.listing_status as enum ('active', 'reserved', 'closed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(btrim(username)) between 2 and 40),
  avatar_url text,
  created_at timestamptz not null default now()
);

create function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  nick text := left(btrim(coalesce(new.raw_user_meta_data->>'username', '')), 40);
begin
  insert into public.profiles(id, username)
  values (new.id, case when char_length(nick) >= 2 then nick else 'Пользователь' end);
  return new;
end;
$$;
create trigger resaler_new_profile after insert on auth.users
for each row execute function public.new_profile();

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  price numeric(12,2) not null check (price between 0 and 9999999999.99),
  category public.listing_category not null,
  description text not null check (char_length(btrim(description)) between 10 and 3000),
  location text not null check (char_length(btrim(location)) between 2 and 100),
  images text[] not null default '{}' check (cardinality(images) <= 6),
  status public.listing_status not null default 'active',
  created_at timestamptz not null default now()
);
create index listings_owner_created on public.listings (owner_id, created_at desc);
create index listings_catalog on public.listings (created_at desc) where status <> 'closed';
create index listings_category_catalog on public.listings (category, created_at desc) where status <> 'closed';

create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  primary key(user_id, listing_id)
);
create index favorites_listing on public.favorites(listing_id);

create table public.reservations (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index reservations_buyer on public.reservations(buyer_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  images text[] not null default '{}' check (cardinality(images) <= 4),
  created_at timestamptz not null default now(),
  unique(author_id, seller_id),
  check (author_id <> seller_id)
);
create index reviews_seller_created on public.reviews(seller_id, created_at desc);

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now(),
  unique(user_a, user_b),
  check (user_a < user_b)
);
create index threads_user_b on public.threads(user_b);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  image_path text,
  created_at timestamptz not null default now(),
  check (char_length(btrim(body)) > 0 or image_path is not null),
  check (image_path is null or (
    split_part(image_path, '/', 1) = thread_id::text
    and split_part(image_path, '/', 2) = sender_id::text
  ))
);
create index messages_thread_created on public.messages(thread_id, created_at desc, id desc);

alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.favorites enable row level security;
alter table public.reservations enable row level security;
alter table public.reviews enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;

revoke all on public.profiles, public.listings, public.favorites, public.reservations,
  public.reviews, public.threads, public.messages from anon, authenticated;
grant select on public.profiles, public.listings, public.reviews to anon, authenticated;
grant update (username, avatar_url) on public.profiles to authenticated;
grant insert (owner_id, title, price, category, description, location, images) on public.listings to authenticated;
grant update (title, price, category, description, location, images) on public.listings to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select on public.reservations, public.threads, public.messages to authenticated;
grant insert (author_id, seller_id, rating, body, images), update (author_id, seller_id, rating, body, images)
  on public.reviews to authenticated;
grant insert (thread_id, sender_id, body, image_path) on public.messages to authenticated;

create policy profile_read on public.profiles for select using (true);
create policy profile_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy listing_read on public.listings for select
  using (status <> 'closed' or owner_id = (select auth.uid()));
create policy listing_create on public.listings for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'active');
create policy listing_update on public.listings for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy favorite_read on public.favorites for select to authenticated using (user_id = (select auth.uid()));
create policy favorite_add on public.favorites for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.listings item where item.id = listing_id and item.status <> 'closed'
  ));
create policy favorite_remove on public.favorites for delete to authenticated using (user_id = (select auth.uid()));
create policy reservations_read on public.reservations for select to authenticated using (
  buyer_id = (select auth.uid()) or exists (
    select 1 from public.listings item where item.id = listing_id and item.owner_id = (select auth.uid())
  )
);

create policy reviews_read on public.reviews for select using (true);
create policy reviews_write on public.reviews for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy reviews_edit on public.reviews for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

create policy threads_read on public.threads for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy messages_read on public.messages for select to authenticated using (
  exists (select 1 from public.threads t where t.id = thread_id)
);
create policy messages_send on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and exists (select 1 from public.threads t where t.id = thread_id)
);

create function public.reserve_listing(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then raise exception 'Войдите, чтобы забронировать товар.'; end if;
  update public.listings set status = 'reserved'
  where id = p_listing and owner_id <> viewer and status = 'active';
  if not found then raise exception 'Объявление недоступно для брони.'; end if;
  insert into public.reservations(listing_id, buyer_id) values (p_listing, viewer);
end;
$$;

create function public.reopen_after_reservation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.listings set status = 'active' where id = old.listing_id and status = 'reserved';
  return old;
end;
$$;
create trigger reservation_removed after delete on public.reservations
for each row execute function public.reopen_after_reservation();

create function public.cancel_reservation(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  seller uuid;
begin
  if viewer is null then raise exception 'Войдите, чтобы отменить бронь.'; end if;
  select owner_id into seller from public.listings where id = p_listing and status = 'reserved' for update;
  if not found then raise exception 'Бронь недоступна.'; end if;
  delete from public.reservations where listing_id = p_listing and (buyer_id = viewer or seller = viewer);
  if not found then raise exception 'Бронь недоступна.'; end if;
end;
$$;

create function public.set_listing_closed(p_listing uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.listings
  set status = (case when p_closed then 'closed' else 'active' end)::public.listing_status
  where id = p_listing and owner_id = auth.uid() and status <> 'reserved';
  if not found then raise exception 'Объявление недоступно. Для снятия забронированного объявления сначала отмените бронь.'; end if;
end;
$$;

create function public.get_or_create_thread(p_other uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  chat_id uuid;
begin
  if viewer is null or p_other is null or viewer = p_other then raise exception 'Диалог недоступен.'; end if;
  insert into public.threads(user_a, user_b) values (least(viewer, p_other), greatest(viewer, p_other))
  on conflict (user_a, user_b) do nothing returning id into chat_id;
  if chat_id is null then
    select id into chat_id from public.threads where user_a = least(viewer, p_other) and user_b = greatest(viewer, p_other);
  end if;
  return chat_id;
end;
$$;

create function public.touch_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.threads set updated_at = greatest(updated_at, new.created_at) where id = new.thread_id;
  return new;
end;
$$;
create trigger received_message after insert on public.messages
for each row execute function public.touch_thread();

create function public.search_listings(p_query text, p_category text, p_city text, p_sort text, p_offset integer)
returns setof public.listings language sql stable security invoker set search_path = '' as $$
  select item.*
  from public.listings item
  where item.status <> 'closed'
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
    case when p_sort = 'recommended' and auth.uid() is not null then exists (
      select 1 from public.favorites favorite
      join public.listings liked on liked.id = favorite.listing_id
      where favorite.user_id = auth.uid() and liked.category = item.category
    ) end desc,
    item.created_at desc, item.id
  offset greatest(p_offset, 0) limit 25;
$$;

revoke all on function public.new_profile(), public.touch_thread(), public.reopen_after_reservation(),
  public.reserve_listing(uuid), public.cancel_reservation(uuid), public.set_listing_closed(uuid, boolean),
  public.get_or_create_thread(uuid), public.search_listings(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_listing(uuid), public.cancel_reservation(uuid),
  public.set_listing_closed(uuid, boolean), public.get_or_create_thread(uuid) to authenticated;
grant execute on function public.search_listings(text, text, text, text, integer) to anon, authenticated;
-- The security-invoker catalog reads favorites even when visited anonymously. Its RLS still hides every row from guests.
grant select on public.favorites to anon;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values
  ('market-media', 'market-media', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('chat-media', 'chat-media', false, 5242880, array['image/jpeg','image/png','image/webp']);

create policy market_uploads on storage.objects for insert to authenticated with check (
  bucket_id = 'market-media' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy chat_uploads on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-media' and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (select 1 from public.threads t where t.id::text = (storage.foldername(name))[1])
);
create policy chat_images on storage.objects for select to authenticated using (
  bucket_id = 'chat-media'
  and exists (select 1 from public.threads t where t.id::text = (storage.foldername(name))[1])
);

alter publication supabase_realtime add table public.messages, public.threads;
