-- Lets an admin choose how long greetings and messages can be, inside bounds the database can carry.
-- The free database holds 500 MB in total, and these texts are read on phones.

create table private.text_limits (
  key text primary key, value integer not null, lowest integer not null, highest integer not null, check (value between lowest and highest)
);
insert into private.text_limits values ('greeting', 5000, 50, 5000), ('message', 100000, 100, 100000);
alter table private.text_limits enable row level security;
revoke all on private.text_limits from public, anon, authenticated;

alter table public.spaces drop constraint spaces_greeting_check;
alter table public.spaces add constraint spaces_greeting_check check (char_length(greeting) <= 5000);
alter table public.gift_secrets drop constraint gift_secrets_message_check;
alter table public.gift_secrets add constraint gift_secrets_message_check check (char_length(message) between 1 and 100000);

create function private.text_limit(p_key text) returns integer language sql stable set search_path = '' as $$
  select value from private.text_limits where key = p_key
$$;
create function public.get_limits() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(key, value) from private.text_limits
$$;
create function public.admin_set_limit(p_key text, p_value integer) returns void language plpgsql volatile security definer set search_path = '' as $$
declare l private.text_limits;
begin
  perform private.require_admin();
  select * into l from private.text_limits where key = p_key for update;
  if l.key is null then raise exception 'That limit doesn’t exist.' using hint = 'not_found'; end if;
  if p_value is null or p_value not between l.lowest and l.highest then
    raise exception 'Choose a number from % to %.', to_char(l.lowest, 'FM999,999'), to_char(l.highest, 'FM999,999') using hint = 'range';
  end if;
  if p_value = l.value then return; end if;
  update private.text_limits set value = p_value where key = p_key;
  perform private.note('limit_' || p_key, to_char(p_value, 'FM999,999'));
end $$;

create or replace function public.create_space(p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); name text := private.clean(p->>'recipientName'); anytime boolean := coalesce((p->>'openAnytime')::boolean, false); out uuid;
begin
  perform private.throttle('create-space', me::text, 20, 86400);
  if (select count(*) from public.spaces where owner_id = me) >= 30 then raise exception 'You can keep up to 30 spaces. Delete one to make another.' using hint = 'limit'; end if;
  if char_length(name) not between 1 and 40 then raise exception 'Add a name of up to 40 characters.' using hint = 'recipientName'; end if;
  if exists (select 1 from private.occasions o where o.event = p->>'event' and not o.enabled) then raise exception 'That occasion isn’t available at the moment. Choose another.' using hint = 'occasion'; end if;
  insert into public.spaces(slug, owner_id, event, recipient_name, greeting, design, unlock_at, timezone, for_other, open_anytime, accept_late)
  values (private.new_slug(), me, p->>'event', name, left(private.clean(p->>'greeting'), private.text_limit('greeting')), p->'design',
    case when anytime then now() else private.parse_unlock(p->>'unlockLocal', p->>'timezone') end, p->>'timezone', coalesce((p->>'forOther')::boolean, false), anytime, anytime) returning id into out;
  insert into private.space_keys(space_id) values (out);
  return out;
end $$;

create or replace function public.update_space(p_id uuid, p jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); s public.spaces; code text := btrim(p->>'passcode'); name text := private.clean(p->>'recipientName');
begin
  select * into s from public.spaces where id = p_id and owner_id = me for update;
  if s.id is null then raise exception 'That space doesn’t exist, or it isn’t yours.' using hint = 'not_found'; end if;
  perform private.throttle('update-space', me::text, 300, 3600);
  if p ? 'recipientName' and char_length(name) not between 1 and 40 then raise exception 'Add a name of up to 40 characters.' using hint = 'recipientName'; end if;
  if p ? 'passcode' then
    if char_length(code) not between 4 and 40 then raise exception 'Use 4 to 40 characters for the passcode.' using hint = 'passcode'; end if;
    update private.space_keys set passcode_hash = extensions.crypt(code, extensions.gen_salt('bf', 9)) where space_id = p_id;
  end if;
  if p->>'visibility' = 'passcode' and not s.has_passcode and not p ? 'passcode' then raise exception 'Choose a passcode first.' using hint = 'passcode'; end if;
  if (p->>'openAnytime')::boolean and s.date_sealed and not s.open_anytime then
    raise exception 'Someone has already left a gift for the chosen day, so it has to stay sealed until then.' using hint = 'date_sealed';
  end if;
  update public.spaces set
    recipient_name = case when p ? 'recipientName' then name else recipient_name end,
    greeting = case when p ? 'greeting' then left(private.clean(p->>'greeting'), greatest(private.text_limit('greeting'), char_length(greeting))) else greeting end,
    design = coalesce(p->'design', design),
    unlock_at = case when (p->>'openAnytime')::boolean then now() when p ? 'unlockLocal' then private.parse_unlock(p->>'unlockLocal', p->>'timezone') else unlock_at end,
    timezone = case when p ? 'unlockLocal' then p->>'timezone' else timezone end,
    open_anytime = case when (p->>'openAnytime')::boolean then true when p ? 'unlockLocal' then false else open_anytime end,
    has_passcode = has_passcode or p ? 'passcode',
    visibility = coalesce(p->>'visibility', visibility),
    gifts_per_visitor = coalesce((p->>'giftsPerVisitor')::integer, gifts_per_visitor),
    names_on_tags = coalesce((p->>'namesOnTags')::boolean, names_on_tags),
    accept_late = coalesce((p->>'openAnytime')::boolean, (p->>'acceptLate')::boolean, accept_late),
    accepting = coalesce((p->>'accepting')::boolean, accepting)
  where id = p_id;
end $$;

create or replace function public.leave_gift(
  p_slug text, p_ticket text, p_visitor text, p_message text, p_appearance jsonb,
  p_from text default null, p_anonymous boolean default false, p_image_path text default null, p_access text default null, p_website text default ''
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.spaces; n text; ip text := private.client_ip(); who text; print text; sender text; body text := private.clean(p_message);
  gift uuid := gen_random_uuid(); keep text := private.random_token(); total int; mine int;
begin
  -- "website" is hidden from people. Anything that fills it in is a script.
  if coalesce(p_website, '') <> '' then raise exception 'The gift could not be sent.' using hint = 'spam'; end if;
  s := private.visitable(p_slug, p_access);
  perform private.throttle('gift-ip', ip, 40, 3600);
  perform private.throttle('gift-space-ip', ip || s.id::text, 12, 600);
  perform private.throttle('gift-space', s.id::text, 120, 3600);
  n := private.check_ticket(s.id, p_ticket);

  if coalesce(p_visitor, '') !~ '^[0-9a-f-]{36}$' then raise exception 'Reload the page and try again.' using hint = 'visitor'; end if;
  if char_length(body) = 0 then raise exception 'Write a message first.' using hint = 'message'; end if;
  if char_length(body) > private.text_limit('message') then raise exception 'That message is over % characters.', to_char(private.text_limit('message'), 'FM999,999') using hint = 'message'; end if;
  if not coalesce(p_anonymous, false) then
    sender := private.clean(p_from);
    if char_length(sender) = 0 then raise exception 'Add your name, or send it anonymously.' using hint = 'from'; end if;
    if char_length(sender) > 40 then raise exception 'That name is over 40 characters.' using hint = 'from'; end if;
  end if;
  if not private.valid_appearance(p_appearance) then raise exception 'That wrapping isn’t available.' using hint = 'appearance'; end if;
  if p_image_path is not null and not exists (
    select 1 from private.uploads u join storage.objects o on o.bucket_id = 'gift-images' and o.name = u.path
    where u.path = p_image_path and u.space_id = s.id and u.nonce = n) then
    raise exception 'The picture didn’t arrive. Try sending again.' using hint = 'image';
  end if;

  who := private.sign('visitor', p_visitor);
  print := private.sign('fingerprint', s.id::text || regexp_replace(lower(body), '\s+', ' ', 'g'));

  -- Locking the row queues gifts to the same space, so the limits can't be raced.
  select * into s from public.spaces where id = s.id for update;
  if s.id is null or not private.is_accepting(s) then raise exception 'This space isn’t taking new gifts.' using hint = 'closed'; end if;
  if exists (select 1 from private.gift_meta where space_id = s.id and nonce = n) then raise exception 'This gift has already been delivered.' using hint = 'duplicate'; end if;
  if exists (select 1 from private.gift_meta where space_id = s.id and fingerprint = print) then raise exception 'A gift with exactly this message is already there.' using hint = 'duplicate'; end if;
  select count(*), count(*) filter (where visitor_hash = who) into total, mine from private.gift_meta where space_id = s.id;
  if mine >= s.gifts_per_visitor then
    raise exception '%', case when s.gifts_per_visitor = 1 then 'You’ve already left a gift here.' else format('You’ve left all %s of your gifts here.', s.gifts_per_visitor) end using hint = 'limit';
  end if;
  if total >= 150 then raise exception 'There’s no room left for another gift.' using hint = 'full'; end if;

  update public.spaces set next_slot = next_slot + 1, date_sealed = true where id = s.id;
  insert into public.gifts(id, space_id, slot, appearance, tag, image_path)
    values (gift, s.id, s.next_slot, p_appearance, case when s.names_on_tags then sender end, p_image_path);
  insert into public.gift_secrets(gift_id, sender, message) values (gift, sender, body);
  insert into private.gift_meta(gift_id, space_id, visitor_hash, nonce, fingerprint, keepsake_hash)
    values (gift, s.id, who, n, print, private.sign('keepsake', keep));
  return jsonb_build_object('slot', s.next_slot, 'keepsake', keep);
end $$;

create or replace function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users), 'usersWeek', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'spaces', (select count(*) from public.spaces), 'spacesWeek', (select count(*) from public.spaces where created_at > now() - interval '7 days'),
    'gifts', (select count(*) from public.gifts), 'giftsWeek', (select count(*) from public.gifts where created_at > now() - interval '7 days'),
    'opened', (select count(*) from public.gifts where opened_at is not null),
    'occasions', (select jsonb_agg(jsonb_build_object('event', o.event, 'enabled', o.enabled, 'spaces', (select count(*) from public.spaces s where s.event = o.event))) from private.occasions o),
    'limits', (select jsonb_agg(jsonb_build_object('key', l.key, 'value', l.value, 'lowest', l.lowest, 'highest', l.highest) order by l.key) from private.text_limits l),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'action', l.action, 'target', l.target, 'at', l.at) order by l.id desc), '[]'::jsonb) from (select * from private.admin_log order by id desc limit 30) l));
end $$;

revoke execute on function private.text_limit(text), public.get_limits(), public.admin_set_limit(text, integer) from public, anon, authenticated;
grant execute on function public.get_limits() to anon, authenticated;
grant execute on function public.admin_set_limit(text, integer) to authenticated;
