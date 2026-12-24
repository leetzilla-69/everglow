-- Site administration: who runs the site, which occasions are offered, removing spaces and blocking people.
-- No function here can return a message, a sender's name or a picture.

create table private.admins (user_id uuid primary key references auth.users(id) on delete cascade, added_at timestamptz not null default now());
create table private.occasions (event text primary key, enabled boolean not null default true);
insert into private.occasions(event) values ('christmas'),('valentine'),('birthday'),('newyear'),('anniversary'),('friendship'),('graduation'),('farewell');
create table private.admin_log (
  id bigint generated always as identity primary key, admin_id uuid references auth.users(id) on delete set null,
  action text not null, target text not null, at timestamptz not null default now()
);
create index admin_log_admin_idx on private.admin_log(admin_id);
alter table private.admins enable row level security;
alter table private.occasions enable row level security;
alter table private.admin_log enable row level security;
revoke all on private.admins, private.occasions, private.admin_log from public, anon, authenticated;

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = auth.uid())
$$;
create function private.is_blocked(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = p_user and banned_until > now())
$$;
create function private.require_admin() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'This page is for the site’s administrator.' using hint = 'not_admin'; end if;
  return auth.uid();
end $$;
create function private.note(p_action text, p_target text) returns void language sql volatile set search_path = '' as $$
  insert into private.admin_log(admin_id, action, target) values (auth.uid(), p_action, left(p_target, 200))
$$;

-- A blocked person can change nothing, even with a session that hasn't expired yet...
create or replace function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to continue.' using hint = 'signed_out'; end if;
  if private.is_blocked(auth.uid()) then raise exception 'This account has been blocked.' using hint = 'blocked'; end if;
  return auth.uid();
end $$;
-- ...and their spaces stop taking visitors.
create or replace function private.can_visit(s public.spaces, p_access text) returns boolean language sql stable set search_path = '' as $$
  select not private.is_blocked(s.owner_id) and (
    (s.owner_id = auth.uid() and auth.uid() is not null)
    or s.visibility = 'link'
    or (s.visibility = 'passcode' and coalesce(p_access = private.access_key(s.id), false)))
$$;

create or replace function public.create_space(p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); name text := private.clean(p->>'recipientName'); anytime boolean := coalesce((p->>'openAnytime')::boolean, false); out uuid;
begin
  perform private.throttle('create-space', me::text, 20, 86400);
  if (select count(*) from public.spaces where owner_id = me) >= 30 then raise exception 'You can keep up to 30 spaces. Delete one to make another.' using hint = 'limit'; end if;
  if char_length(name) not between 1 and 40 then raise exception 'Add a name of up to 40 characters.' using hint = 'recipientName'; end if;
  if exists (select 1 from private.occasions o where o.event = p->>'event' and not o.enabled) then raise exception 'That occasion isn’t available at the moment. Choose another.' using hint = 'occasion'; end if;
  insert into public.spaces(slug, owner_id, event, recipient_name, greeting, design, unlock_at, timezone, for_other, open_anytime, accept_late)
  values (private.new_slug(), me, p->>'event', name, left(private.clean(p->>'greeting'), 200), p->'design',
    case when anytime then now() else private.parse_unlock(p->>'unlockLocal', p->>'timezone') end, p->>'timezone', coalesce((p->>'forOther')::boolean, false), anytime, anytime) returning id into out;
  insert into private.space_keys(space_id) values (out);
  return out;
end $$;

-- Which occasions new spaces can use. Existing spaces are never affected.
create function public.get_occasions() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(event order by event), '[]'::jsonb) from private.occasions where enabled
$$;
create function public.am_i_admin() returns boolean language sql stable security definer set search_path = '' as $$ select private.is_admin() $$;

create function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users), 'usersWeek', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'spaces', (select count(*) from public.spaces), 'spacesWeek', (select count(*) from public.spaces where created_at > now() - interval '7 days'),
    'gifts', (select count(*) from public.gifts), 'giftsWeek', (select count(*) from public.gifts where created_at > now() - interval '7 days'),
    'opened', (select count(*) from public.gifts where opened_at is not null),
    'occasions', (select jsonb_agg(jsonb_build_object('event', o.event, 'enabled', o.enabled, 'spaces', (select count(*) from public.spaces s where s.event = o.event))) from private.occasions o),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'action', l.action, 'target', l.target, 'at', l.at) order by l.id desc), '[]'::jsonb) from (select * from private.admin_log order by id desc limit 30) l));
end $$;

create function private.like_text(p text) returns text language sql immutable set search_path = '' as $$
  select '%' || replace(replace(replace(left(coalesce(btrim(p), ''), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

create function public.admin_spaces(p_search text default '', p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := private.like_text(p_search);
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'event', s.event, 'recipientName', s.recipient_name, 'greeting', s.greeting, 'owner', s.email,
      'visibility', s.visibility, 'unlockAt', s.unlock_at, 'anytime', s.open_anytime, 'timezone', s.timezone, 'createdAt', s.created_at, 'count', (select count(*) from public.gifts g where g.space_id = s.id)) order by s.created_at desc), '[]'::jsonb)
    from (select sp.*, u.email from public.spaces sp join auth.users u on u.id = sp.owner_id
          where sp.recipient_name ilike q or sp.greeting ilike q or u.email ilike q or sp.slug ilike q order by sp.created_at desc limit 25 offset greatest(p_offset, 0)) s);
end $$;

create function public.admin_users(p_search text default '', p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := private.like_text(p_search);
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'name', left(u.raw_user_meta_data->>'name', 60), 'createdAt', u.created_at, 'lastSeen', u.last_sign_in_at,
      'blocked', coalesce(u.banned_until > now(), false), 'admin', exists (select 1 from private.admins a where a.user_id = u.id), 'spaces', (select count(*) from public.spaces s where s.owner_id = u.id)) order by u.created_at desc), '[]'::jsonb)
    from (select * from auth.users where email ilike q or raw_user_meta_data->>'name' ilike q order by created_at desc limit 25 offset greatest(p_offset, 0)) u);
end $$;

create function public.admin_set_occasion(p_event text, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  -- Locks the list, so two switches at once can't turn off the last one.
  perform 1 from private.occasions for update;
  if not p_on and not exists (select 1 from private.occasions where enabled and event <> p_event) then raise exception 'Keep at least one occasion on.' using hint = 'last'; end if;
  update private.occasions set enabled = p_on where event = p_event and enabled is distinct from p_on;
  if found then perform private.note(case when p_on then 'occasion_on' else 'occasion_off' end, p_event); end if;
end $$;

-- Paths only, so the pictures can be deleted along with the space. The admin can't open them.
create function public.admin_space_pictures(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(image_path), '[]'::jsonb) from public.gifts where space_id = p_id and image_path is not null);
end $$;
create function public.admin_remove_space(p_id uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t text;
begin
  perform private.require_admin();
  delete from public.spaces s using auth.users u where s.id = p_id and u.id = s.owner_id returning s.recipient_name || ' (' || s.event || '), ' || u.email into t;
  if t is null then raise exception 'That space is already gone.' using hint = 'not_found'; end if;
  perform private.note('space_removed', t);
end $$;
create function public.admin_set_blocked(p_user uuid, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t text;
begin
  perform private.require_admin();
  if exists (select 1 from private.admins where user_id = p_user) then raise exception 'An administrator can’t be blocked.' using hint = 'is_admin'; end if;
  update auth.users set banned_until = case when p_on then now() + interval '100 years' end where id = p_user returning email into t;
  if t is null then raise exception 'That account is already gone.' using hint = 'not_found'; end if;
  perform private.note(case when p_on then 'user_blocked' else 'user_unblocked' end, t);
end $$;

create function private.admin_image(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (select 1 from public.gifts where image_path = p_path)
$$;
create policy "admins find pictures to delete" on storage.objects for select to authenticated
  using (bucket_id = 'gift-images' and storage.allow_any_operation(array['object.delete', 'object.delete_many']) and private.admin_image(name));
create policy "admins delete pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'gift-images' and private.admin_image(name));

revoke execute on function private.is_admin(), private.is_blocked(uuid), private.require_admin(), private.note(text, text), private.like_text(text), private.admin_image(text) from public, anon, authenticated;
grant execute on function private.admin_image(text) to authenticated;
revoke execute on function public.get_occasions(), public.am_i_admin(), public.admin_overview(), public.admin_spaces(text, integer), public.admin_users(text, integer),
  public.admin_set_occasion(text, boolean), public.admin_space_pictures(uuid), public.admin_remove_space(uuid), public.admin_set_blocked(uuid, boolean) from public, anon, authenticated;
grant execute on function public.get_occasions() to anon, authenticated;
grant execute on function public.am_i_admin(), public.admin_overview(), public.admin_spaces(text, integer), public.admin_users(text, integer),
  public.admin_set_occasion(text, boolean), public.admin_space_pictures(uuid), public.admin_remove_space(uuid), public.admin_set_blocked(uuid, boolean) to authenticated;
