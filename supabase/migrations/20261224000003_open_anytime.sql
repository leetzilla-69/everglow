-- Lets an owner choose "any time" instead of a day. The opening time is then simply the moment the space was
-- made, so every existing lock check keeps working unchanged. It can't be switched on once a gift has been left
-- for a chosen day: that sender was promised a sealed box.
alter table public.spaces add column open_anytime boolean not null default false;

create or replace function public.get_space(p_slug text, p_access text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.spaces;
begin
  select * into s from public.spaces where slug = p_slug;
  if s.id is null then return jsonb_build_object('state', 'missing'); end if;
  if not private.can_visit(s, p_access) then return jsonb_build_object('state', case when s.visibility = 'passcode' then 'passcode' else 'closed' end); end if;
  return jsonb_build_object(
    'state', 'ok', 'slug', s.slug, 'event', s.event, 'recipientName', s.recipient_name, 'greeting', s.greeting, 'design', s.design,
    'unlockAt', s.unlock_at, 'timezone', s.timezone, 'serverNow', now(), 'unlocked', s.unlock_at <= now(), 'anytime', s.open_anytime,
    'accepting', private.is_accepting(s), 'namesOnTags', s.names_on_tags, 'isOwner', coalesce(s.owner_id = auth.uid(), false),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('key', g.slot::text, 'slot', g.slot, 'appearance', g.appearance, 'tag', g.tag) order by g.slot)
                       from public.gifts g where g.space_id = s.id), '[]'::jsonb));
end $$;

create or replace function public.my_spaces() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'event', s.event, 'recipientName', s.recipient_name, 'unlockAt', s.unlock_at, 'timezone', s.timezone,
      'serverNow', now(), 'unlocked', s.unlock_at <= now(), 'anytime', s.open_anytime, 'forOther', s.for_other, 'claimed', s.claimed_at is not null,
      'count', (select count(*) from public.gifts g where g.space_id = s.id), 'opened', (select count(*) from public.gifts g where g.space_id = s.id and g.opened_at is not null))
    order by s.unlock_at <= now(), abs(extract(epoch from s.unlock_at - now()))), '[]'::jsonb)
  from public.spaces s
$$;

create or replace function public.owner_space(p_id uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'slug', s.slug, 'event', s.event, 'recipientName', s.recipient_name, 'greeting', s.greeting, 'design', s.design,
    'unlockAt', s.unlock_at, 'timezone', s.timezone, 'serverNow', now(), 'unlocked', s.unlock_at <= now(), 'anytime', s.open_anytime, 'visibility', s.visibility, 'hasPasscode', s.has_passcode,
    'giftsPerVisitor', s.gifts_per_visitor, 'namesOnTags', s.names_on_tags, 'acceptLate', s.accept_late, 'accepting', s.accepting, 'dateSealed', s.date_sealed,
    'forOther', s.for_other, 'claimed', s.claimed_at is not null,
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'key', g.slot::text, 'slot', g.slot, 'appearance', g.appearance, 'tag', g.tag, 'createdAt', g.created_at,
        'opened', g.opened_at is not null, 'favourite', g.favourite, 'imagePath', g.image_path) order by g.slot) from public.gifts g where g.space_id = s.id), '[]'::jsonb))
  from public.spaces s where s.id = p_id
$$;

create or replace function public.create_space(p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); name text := private.clean(p->>'recipientName'); anytime boolean := coalesce((p->>'openAnytime')::boolean, false); out uuid;
begin
  perform private.throttle('create-space', me::text, 20, 86400);
  if (select count(*) from public.spaces where owner_id = me) >= 30 then raise exception 'You can keep up to 30 spaces. Delete one to make another.' using hint = 'limit'; end if;
  if char_length(name) not between 1 and 40 then raise exception 'Add a name of up to 40 characters.' using hint = 'recipientName'; end if;
  insert into public.spaces(slug, owner_id, event, recipient_name, greeting, design, unlock_at, timezone, for_other, open_anytime, accept_late)
  values (private.new_slug(), me, p->>'event', name, left(private.clean(p->>'greeting'), 200), p->'design',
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
    greeting = case when p ? 'greeting' then left(private.clean(p->>'greeting'), 200) else greeting end,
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
