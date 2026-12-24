-- EVERGLOW schema.
--
-- How the lock works
--   * Messages live only in gift_secrets. Its single RLS policy lets a row out when the reader owns the
--     space, the opening time has passed by the DATABASE clock, and the gift has been opened.
--   * Browsers can never insert or update a table. Every write goes through a function below.
--   * Internal bookkeeping sits in the "private" schema, which the API does not expose.

create schema if not exists private;
revoke all on schema private from public;

-- Tables ------------------------------------------------------------------------------------------

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (event in ('christmas','valentine','birthday','newyear','anniversary','friendship','graduation','farewell')),
  recipient_name text not null check (char_length(recipient_name) between 1 and 40),
  greeting text not null default '' check (char_length(greeting) <= 200),
  design jsonb not null check (jsonb_typeof(design) = 'object' and pg_column_size(design) < 4096),
  unlock_at timestamptz not null,
  timezone text not null,
  visibility text not null default 'link' check (visibility in ('link','passcode','closed')),
  has_passcode boolean not null default false,
  gifts_per_visitor integer not null default 1 check (gifts_per_visitor between 1 and 20),
  names_on_tags boolean not null default false,
  accept_late boolean not null default false,
  accepting boolean not null default true,
  -- Set by the first gift. From then on the opening time can only move later.
  date_sealed boolean not null default false,
  next_slot integer not null default 0,
  -- Made for someone else: nothing opens until that person has claimed it.
  for_other boolean not null default false,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  check (visibility <> 'passcode' or has_passcode)
);
create index spaces_owner_idx on public.spaces(owner_id, created_at desc);

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  slot integer not null,
  appearance jsonb not null,
  -- The sender's name, only where they were told it would be visible.
  tag text check (char_length(tag) <= 40),
  image_path text unique,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  favourite boolean not null default false,
  unique (space_id, slot)
);

create table public.gift_secrets (
  gift_id uuid primary key references public.gifts(id) on delete cascade,
  sender text check (char_length(sender) between 1 and 40),
  message text not null check (char_length(message) between 1 and 2000),
  reply text check (char_length(reply) between 1 and 1000),
  replied_at timestamptz
);

create table private.settings (key text primary key, value text not null);
insert into private.settings values ('signing_key', encode(extensions.gen_random_bytes(32), 'hex'));

create table private.space_keys (
  space_id uuid primary key references public.spaces(id) on delete cascade,
  passcode_hash text,
  claim_hash text unique
);

create table private.gift_meta (
  gift_id uuid primary key references public.gifts(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  visitor_hash text not null,
  nonce text not null,
  fingerprint text not null,
  keepsake_hash text not null unique,
  unique (space_id, nonce),
  unique (space_id, fingerprint)
);
create index gift_meta_visitor_idx on private.gift_meta(space_id, visitor_hash);

create table private.uploads (
  path text primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  nonce text not null,
  created_at timestamptz not null default now(),
  unique (space_id, nonce)
);

create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);
create index rate_limits_window_idx on private.rate_limits(window_start);

-- Row Level Security --------------------------------------------------------------------------------

alter table public.spaces enable row level security;
alter table public.gifts enable row level security;
alter table public.gift_secrets enable row level security;
alter table private.settings enable row level security;
alter table private.space_keys enable row level security;
alter table private.gift_meta enable row level security;
alter table private.uploads enable row level security;
alter table private.rate_limits enable row level security;

revoke all on public.spaces, public.gifts, public.gift_secrets from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated;
grant select, delete on public.spaces, public.gifts to authenticated;
grant select on public.gift_secrets to authenticated;

create policy "owners read their spaces" on public.spaces for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owners delete their spaces" on public.spaces for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "owners see gifts, not messages" on public.gifts for select to authenticated
  using (exists (select 1 from public.spaces s where s.id = space_id and s.owner_id = (select auth.uid())));
create policy "owners delete gifts" on public.gifts for delete to authenticated
  using (exists (select 1 from public.spaces s where s.id = space_id and s.owner_id = (select auth.uid())));

create policy "owners read opened messages after the opening time" on public.gift_secrets for select to authenticated
  using (exists (
    select 1 from public.gifts g join public.spaces s on s.id = g.space_id
    where g.id = gift_id
      and s.owner_id = (select auth.uid())
      and s.unlock_at <= now()
      and (not s.for_other or s.claimed_at is not null)
      and g.opened_at is not null
  ));

-- Guards that hold even against a mistake in a function below -------------------------------------------

create function private.guard_space_date() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.date_sealed and (not new.date_sealed or new.unlock_at < old.unlock_at) then
    raise exception 'Someone has already left a gift, so the opening date can move later but not earlier.' using hint = 'date_sealed';
  end if;
  return new;
end $$;
create trigger guard_space_date before update on public.spaces for each row execute function private.guard_space_date();

create function private.guard_gift_open() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.opened_at is not null and not exists (
    select 1 from public.spaces s where s.id = new.space_id and s.unlock_at <= now() and (not s.for_other or s.claimed_at is not null)
  ) then
    raise exception 'This gift is still sealed.' using hint = 'sealed';
  end if;
  return new;
end $$;
create trigger guard_gift_open before insert or update of opened_at on public.gifts for each row execute function private.guard_gift_open();

-- Private helpers ---------------------------------------------------------------------------------------

create function private.sign(purpose text, value text) returns text language sql stable set search_path = '' as $$
  select encode(extensions.hmac(purpose || ':' || value, (select s.value from private.settings s where s.key = 'signing_key'), 'sha256'), 'hex')
$$;

create function private.client_ip() returns text language sql stable set search_path = '' as $$
  select coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(h->>'x-forwarded-for', ',', 1), 'local')
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb h) q
$$;

create function private.throttle(name text, who text, max_count integer, seconds integer) returns void
language plpgsql set search_path = '' as $$
declare n integer;
begin
  insert into private.rate_limits as r (key, window_start)
  values (name || ':' || private.sign('limit', who), to_timestamp(floor(extract(epoch from now()) / seconds) * seconds))
  on conflict (key, window_start) do update set count = r.count + 1 returning r.count into n;
  if random() < 0.02 then delete from private.rate_limits where window_start < now() - interval '1 day'; end if;
  if n > max_count then
    raise exception 'That’s a lot of tries in a short time. Wait a few minutes, then try again.' using hint = 'rate_limited';
  end if;
end $$;

create function private.require_user() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to continue.' using hint = 'signed_out'; end if;
  return auth.uid();
end $$;

-- Trims, normalises, and drops control characters and text-direction overrides.
create function private.clean(t text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(normalize(coalesce(t, ''), nfc), '[\u0001-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]', '', 'g'), E' \n\t')
$$;

create function private.valid_appearance(a jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(a) = 'object'
    and (select count(*) from jsonb_object_keys(a)) = 5
    and a->>'shape' in ('cube','tall','flat','round','hex','heart','envelope')
    and a->>'wrap' in ('matte','satin','foil','holographic','velvet','kraft','stripes','tartan','dots','snowflakes','stars','marble')
    and a->>'ribbon' in ('classic','rosette','simple','twine')
    and a->>'color' ~ '^#[0-9a-fA-F]{6}$'
    and a->>'ribbonColor' ~ '^#[0-9a-fA-F]{6}$', false)
$$;

create function private.random_token() returns text language sql volatile set search_path = '' as $$
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_')
$$;

-- 12 characters from a 31-letter alphabet, about 59 bits: readable, not guessable.
create function private.new_slug() returns text language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyz'; out text := ''; b integer;
begin
  while char_length(out) < 12 loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 248 then out := out || substr(alphabet, b % 31 + 1, 1); end if;
  end loop;
  return out;
end $$;

create function private.parse_unlock(local_time text, tz text) returns timestamptz language plpgsql stable set search_path = '' as $$
declare t timestamptz;
begin
  begin
    if local_time !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' or char_length(tz) > 64 then raise exception 'bad'; end if;
    t := (local_time::timestamp) at time zone tz;
  exception when others then raise exception 'Choose an opening date, time and time zone.' using hint = 'bad_date';
  end;
  if t < now() + interval '1 minute' then raise exception 'Choose an opening time in the future.' using hint = 'bad_date'; end if;
  if t > now() + interval '5 years' then raise exception 'Choose a date within the next five years.' using hint = 'bad_date'; end if;
  return t;
end $$;

create function private.access_key(p_space uuid) returns text language sql stable set search_path = '' as $$
  select private.sign('access', p_space::text || ':' || coalesce((select passcode_hash from private.space_keys where space_id = p_space), ''))
$$;

create function private.can_visit(s public.spaces, p_access text) returns boolean language sql stable set search_path = '' as $$
  select s.owner_id = auth.uid() and auth.uid() is not null
    or s.visibility = 'link'
    or (s.visibility = 'passcode' and coalesce(p_access = private.access_key(s.id), false))
$$;

create function private.is_accepting(s public.spaces) returns boolean language sql stable set search_path = '' as $$
  select s.accepting and (s.unlock_at > now() or s.accept_late)
$$;

-- Loads a space for a visitor who wants to leave something, or explains why they can't.
create function private.visitable(p_slug text, p_access text) returns public.spaces language plpgsql stable set search_path = '' as $$
declare s public.spaces;
begin
  select * into s from public.spaces where slug = p_slug;
  if s.id is null then raise exception 'Nothing lives at this address.' using hint = 'not_found'; end if;
  if not private.can_visit(s, p_access) then raise exception 'This space is private.' using hint = 'private'; end if;
  if not private.is_accepting(s) then raise exception 'This space isn’t taking new gifts.' using hint = 'closed'; end if;
  return s;
end $$;

-- A signed, single-use ticket: nonce.millis.signature. Returns the nonce.
create function private.check_ticket(p_space uuid, p_ticket text) returns text language plpgsql stable set search_path = '' as $$
declare p text[] := string_to_array(coalesce(p_ticket, ''), '.'); age numeric;
begin
  if array_length(p, 1) is distinct from 3 or p[3] is distinct from private.sign('ticket', p_space::text || p[1] || p[2]) then
    raise exception 'This form has expired. Try sending again.' using hint = 'ticket';
  end if;
  age := extract(epoch from clock_timestamp()) * 1000 - p[2]::numeric;
  if age > 43200000 then raise exception 'This form has expired. Try sending again.' using hint = 'ticket'; end if;
  if age < 2500 then raise exception 'That was very fast. Try again in a moment.' using hint = 'too_fast'; end if;
  return p[1];
end $$;

-- What visitors can call ------------------------------------------------------------------------------------

-- Never touches gift_secrets.
create function public.get_space(p_slug text, p_access text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.spaces;
begin
  select * into s from public.spaces where slug = p_slug;
  if s.id is null then return jsonb_build_object('state', 'missing'); end if;
  if not private.can_visit(s, p_access) then return jsonb_build_object('state', case when s.visibility = 'passcode' then 'passcode' else 'closed' end); end if;
  return jsonb_build_object(
    'state', 'ok', 'slug', s.slug, 'event', s.event, 'recipientName', s.recipient_name, 'greeting', s.greeting, 'design', s.design,
    'unlockAt', s.unlock_at, 'timezone', s.timezone, 'serverNow', now(), 'unlocked', s.unlock_at <= now(),
    'accepting', private.is_accepting(s), 'namesOnTags', s.names_on_tags, 'isOwner', coalesce(s.owner_id = auth.uid(), false),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('key', g.slot::text, 'slot', g.slot, 'appearance', g.appearance, 'tag', g.tag) order by g.slot)
                       from public.gifts g where g.space_id = s.id), '[]'::jsonb));
end $$;

-- Returns a result instead of raising, so that wrong guesses are still counted.
create function public.enter_passcode(p_slug text, p_passcode text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.spaces; h text;
begin
  select * into s from public.spaces where slug = p_slug and visibility = 'passcode';
  if s.id is null then raise exception 'Nothing lives at this address.' using hint = 'not_found'; end if;
  perform private.throttle('passcode', private.client_ip() || s.id::text, 8, 600);
  perform private.throttle('passcode-all', s.id::text, 200, 3600);
  select passcode_hash into h from private.space_keys where space_id = s.id;
  if h is null or extensions.crypt(btrim(left(coalesce(p_passcode, ''), 40)), h) <> h then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'access', private.access_key(s.id));
end $$;

create function public.start_gift(p_slug text, p_access text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare s public.spaces; nonce text := encode(extensions.gen_random_bytes(12), 'hex'); ts text := floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text;
begin
  perform private.throttle('ticket', private.client_ip(), 60, 600);
  s := private.visitable(p_slug, p_access);
  return nonce || '.' || ts || '.' || private.sign('ticket', s.id::text || nonce || ts);
end $$;

-- Reserves one storage path for one ticket.
create function public.start_upload(p_slug text, p_ticket text, p_access text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare s public.spaces; n text; out text;
begin
  perform private.throttle('upload', private.client_ip(), 20, 3600);
  s := private.visitable(p_slug, p_access);
  n := private.check_ticket(s.id, p_ticket);
  insert into private.uploads(path, space_id, nonce) values (s.id::text || '/' || gen_random_uuid()::text || '.webp', s.id, n)
  on conflict (space_id, nonce) do update set path = excluded.path, created_at = now() returning path into out;
  return out;
end $$;

create function public.leave_gift(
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
  if char_length(body) > 2000 then raise exception 'That message is over 2,000 characters.' using hint = 'message'; end if;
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

-- The sender's private page. Shows whether it was opened and any reply, never the message.
create function public.get_keepsake(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('event', s.event, 'recipientName', s.recipient_name, 'appearance', g.appearance, 'slug', s.slug,
    'unlockAt', s.unlock_at, 'timezone', s.timezone, 'serverNow', now(), 'opened', g.opened_at is not null, 'reply', x.reply)
  from private.gift_meta m join public.gifts g on g.id = m.gift_id join public.gift_secrets x on x.gift_id = g.id join public.spaces s on s.id = g.space_id
  where m.keepsake_hash = private.sign('keepsake', left(coalesce(p_token, ''), 100))
$$;

-- What owners can call ----------------------------------------------------------------------------------------
-- The readers run as the caller, so RLS decides what comes back.

create function public.my_spaces() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'event', s.event, 'recipientName', s.recipient_name, 'unlockAt', s.unlock_at, 'timezone', s.timezone,
      'serverNow', now(), 'unlocked', s.unlock_at <= now(), 'forOther', s.for_other, 'claimed', s.claimed_at is not null,
      'count', (select count(*) from public.gifts g where g.space_id = s.id), 'opened', (select count(*) from public.gifts g where g.space_id = s.id and g.opened_at is not null))
    order by s.unlock_at <= now(), abs(extract(epoch from s.unlock_at - now()))), '[]'::jsonb)
  from public.spaces s
$$;

create function public.owner_space(p_id uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'slug', s.slug, 'event', s.event, 'recipientName', s.recipient_name, 'greeting', s.greeting, 'design', s.design,
    'unlockAt', s.unlock_at, 'timezone', s.timezone, 'serverNow', now(), 'unlocked', s.unlock_at <= now(), 'visibility', s.visibility, 'hasPasscode', s.has_passcode,
    'giftsPerVisitor', s.gifts_per_visitor, 'namesOnTags', s.names_on_tags, 'acceptLate', s.accept_late, 'accepting', s.accepting, 'dateSealed', s.date_sealed,
    'forOther', s.for_other, 'claimed', s.claimed_at is not null,
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'key', g.slot::text, 'slot', g.slot, 'appearance', g.appearance, 'tag', g.tag, 'createdAt', g.created_at,
        'opened', g.opened_at is not null, 'favourite', g.favourite, 'imagePath', g.image_path) order by g.slot) from public.gifts g where g.space_id = s.id), '[]'::jsonb))
  from public.spaces s where s.id = p_id
$$;

create function public.opened_gifts(p_space uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'slot', g.slot, 'appearance', g.appearance, 'from', x.sender, 'message', x.message, 'imagePath', g.image_path,
    'favourite', g.favourite, 'reply', x.reply, 'createdAt', g.created_at, 'openedAt', g.opened_at) order by g.slot), '[]'::jsonb)
  from public.gifts g join public.gift_secrets x on x.gift_id = g.id where g.space_id = p_space
$$;

create function public.create_space(p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); name text := private.clean(p->>'recipientName'); out uuid;
begin
  perform private.throttle('create-space', me::text, 20, 86400);
  if (select count(*) from public.spaces where owner_id = me) >= 30 then raise exception 'You can keep up to 30 spaces. Delete one to make another.' using hint = 'limit'; end if;
  if char_length(name) not between 1 and 40 then raise exception 'Add a name of up to 40 characters.' using hint = 'recipientName'; end if;
  insert into public.spaces(slug, owner_id, event, recipient_name, greeting, design, unlock_at, timezone, for_other)
  values (private.new_slug(), me, p->>'event', name, left(private.clean(p->>'greeting'), 200), p->'design',
    private.parse_unlock(p->>'unlockLocal', p->>'timezone'), p->>'timezone', coalesce((p->>'forOther')::boolean, false)) returning id into out;
  insert into private.space_keys(space_id) values (out);
  return out;
end $$;

-- Changes only the keys present in p.
create function public.update_space(p_id uuid, p jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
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
  update public.spaces set
    recipient_name = case when p ? 'recipientName' then name else recipient_name end,
    greeting = case when p ? 'greeting' then left(private.clean(p->>'greeting'), 200) else greeting end,
    design = coalesce(p->'design', design),
    unlock_at = case when p ? 'unlockLocal' then private.parse_unlock(p->>'unlockLocal', p->>'timezone') else unlock_at end,
    timezone = case when p ? 'unlockLocal' then p->>'timezone' else timezone end,
    has_passcode = has_passcode or p ? 'passcode',
    visibility = coalesce(p->>'visibility', visibility),
    gifts_per_visitor = coalesce((p->>'giftsPerVisitor')::integer, gifts_per_visitor),
    names_on_tags = coalesce((p->>'namesOnTags')::boolean, names_on_tags),
    accept_late = coalesce((p->>'acceptLate')::boolean, accept_late),
    accepting = coalesce((p->>'accepting')::boolean, accepting)
  where id = p_id;
end $$;

create function public.open_gift(p_id uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); g public.gifts; s public.spaces; x public.gift_secrets;
begin
  select * into g from public.gifts where id = p_id;
  select * into s from public.spaces where id = g.space_id and owner_id = me;
  if s.id is null then raise exception 'That gift doesn’t exist.' using hint = 'not_found'; end if;
  if s.unlock_at > now() then raise exception 'This gift is still sealed.' using hint = 'sealed'; end if;
  if s.for_other and s.claimed_at is null then raise exception 'Only the person this was made for can open the gifts. Send them their private link first.' using hint = 'unclaimed'; end if;
  update public.gifts set opened_at = coalesce(opened_at, now()) where id = p_id returning * into g;
  select * into x from public.gift_secrets where gift_id = p_id;
  return jsonb_build_object('id', g.id, 'slot', g.slot, 'appearance', g.appearance, 'from', x.sender, 'message', x.message, 'imagePath', g.image_path,
    'favourite', g.favourite, 'reply', x.reply, 'createdAt', g.created_at, 'openedAt', g.opened_at);
end $$;

create function private.require_opened(p_id uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.gifts g join public.spaces s on s.id = g.space_id where g.id = p_id and s.owner_id = private.require_user() and g.opened_at is not null) then
    raise exception 'Open the gift first.' using hint = 'not_found';
  end if;
end $$;
create function public.set_favourite(p_id uuid, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
begin perform private.require_opened(p_id); update public.gifts set favourite = coalesce(p_on, false) where id = p_id; end $$;
create function public.reply_to_gift(p_id uuid, p_text text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t text := private.clean(p_text);
begin
  perform private.require_opened(p_id);
  if char_length(t) not between 1 and 1000 then raise exception 'Write a reply of up to 1,000 characters.' using hint = 'reply'; end if;
  update public.gift_secrets set reply = t, replied_at = now() where gift_id = p_id;
end $$;

-- A one-time link that hands the space to its recipient. A new link replaces the old one.
create function public.make_claim_link(p_id uuid) returns text language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); t text := private.random_token();
begin
  if not exists (select 1 from public.spaces where id = p_id and owner_id = me and for_other and claimed_at is null) then raise exception 'That space can’t be handed over.' using hint = 'not_found'; end if;
  update private.space_keys set claim_hash = private.sign('claim', t) where space_id = p_id;
  return t;
end $$;
create function public.claim_space(p_token text) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.require_user(); s public.spaces;
begin
  perform private.throttle('claim', me::text, 20, 3600);
  select sp.* into s from public.spaces sp join private.space_keys k on k.space_id = sp.id where k.claim_hash = private.sign('claim', left(coalesce(p_token, ''), 100)) for update of sp;
  if s.id is null or s.claimed_at is not null then raise exception 'This link has already been used or replaced. Ask for a new one.' using hint = 'not_found'; end if;
  if s.owner_id = me then raise exception 'You made this space for someone else. They need to accept it from their own account.' using hint = 'own_space'; end if;
  update public.spaces set owner_id = me, claimed_at = now() where id = s.id;
  update private.space_keys set claim_hash = null where space_id = s.id;
  return s.id;
end $$;

create function public.delete_account() returns void language plpgsql volatile security definer set search_path = '' as $$
begin delete from auth.users where id = private.require_user(); end $$;

-- Pictures -----------------------------------------------------------------------------------------------------

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('gift-images', 'gift-images', false, 2097152, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.upload_allowed(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.uploads where path = p_path and created_at > now() - interval '15 minutes')
$$;
create function private.image_owned(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gifts g join public.spaces s on s.id = g.space_id where g.image_path = p_path and s.owner_id = auth.uid())
$$;
create function private.image_readable(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gifts g join public.spaces s on s.id = g.space_id
    where g.image_path = p_path and s.owner_id = auth.uid() and s.unlock_at <= now() and (not s.for_other or s.claimed_at is not null) and g.opened_at is not null)
$$;

create policy "visitors upload to a reserved path" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'gift-images' and private.upload_allowed(name));
create policy "owners see pictures of opened gifts" on storage.objects for select to authenticated
  using (bucket_id = 'gift-images' and private.image_readable(name));
-- Deleting needs the row to be visible. This makes it visible to the delete call and to nothing else.
create policy "owners find pictures to delete" on storage.objects for select to authenticated
  using (bucket_id = 'gift-images' and storage.allow_any_operation(array['object.delete', 'object.delete_many']) and private.image_owned(name));
create policy "owners delete pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'gift-images' and private.image_owned(name));

-- Who may call what -----------------------------------------------------------------------------------------------

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on function private.upload_allowed(text), private.image_owned(text), private.image_readable(text) to anon, authenticated;

grant execute on function public.get_space(text, text), public.enter_passcode(text, text), public.start_gift(text, text), public.start_upload(text, text, text),
  public.leave_gift(text, text, text, text, jsonb, text, boolean, text, text, text), public.get_keepsake(text) to anon, authenticated;
grant execute on function public.my_spaces(), public.owner_space(uuid), public.opened_gifts(uuid), public.create_space(jsonb), public.update_space(uuid, jsonb),
  public.open_gift(uuid), public.set_favourite(uuid, boolean), public.reply_to_gift(uuid, text), public.make_claim_link(uuid), public.claim_space(text), public.delete_account() to authenticated;
