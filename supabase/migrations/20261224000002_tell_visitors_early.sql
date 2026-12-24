-- Tells a visitor they've used up their gifts before they wrap one and upload a picture, not after.
drop function public.start_gift(text, text);

create function public.start_gift(p_slug text, p_access text default null, p_visitor text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare s public.spaces; nonce text := encode(extensions.gen_random_bytes(12), 'hex'); ts text := floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text;
begin
  perform private.throttle('ticket', private.client_ip(), 60, 600);
  s := private.visitable(p_slug, p_access);
  if p_visitor is not null and (select count(*) from private.gift_meta where space_id = s.id and visitor_hash = private.sign('visitor', p_visitor)) >= s.gifts_per_visitor then
    raise exception '%', case when s.gifts_per_visitor = 1 then 'You’ve already left a gift here.' else format('You’ve left all %s of your gifts here.', s.gifts_per_visitor) end using hint = 'limit';
  end if;
  return nonce || '.' || ts || '.' || private.sign('ticket', s.id::text || nonce || ts);
end $$;

revoke execute on function public.start_gift(text, text, text) from public, anon, authenticated;
grant execute on function public.start_gift(text, text, text) to anon, authenticated;
