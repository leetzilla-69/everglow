-- A privacy page the admin can edit.
create table private.pages (key text primary key, sections jsonb not null, updated_at timestamptz not null default now());
alter table private.pages enable row level security;
revoke all on private.pages from public, anon, authenticated;

-- Null means the text that ships with the site.
create function public.get_privacy() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sections', sections, 'updatedAt', updated_at) from private.pages where key = 'privacy'
$$;
create function public.admin_set_privacy(p_sections jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
declare clean jsonb;
begin
  perform private.require_admin();
  if p_sections is null then
    delete from private.pages where key = 'privacy'; perform private.note('privacy_reset', 'privacy'); return;
  end if;
  if jsonb_typeof(p_sections) <> 'array' or jsonb_array_length(p_sections) not between 1 and 20 then raise exception 'Keep between 1 and 20 sections.' using hint = 'sections'; end if;
  select jsonb_agg(jsonb_build_object('title', private.clean(e->>'title'), 'text', private.clean(e->>'text')) order by n) into clean from jsonb_array_elements(p_sections) with ordinality t(e, n);
  if exists (select 1 from jsonb_array_elements(clean) e where char_length(e->>'title') not between 1 and 80 or char_length(e->>'text') not between 1 and 3000) then
    raise exception 'Give every section a title of up to 80 characters and a text of up to 3,000.' using hint = 'sections';
  end if;
  insert into private.pages(key, sections) values ('privacy', clean) on conflict (key) do update set sections = excluded.sections, updated_at = now();
  perform private.note('privacy_edited', 'privacy');
end $$;

revoke execute on function public.get_privacy(), public.admin_set_privacy(jsonb) from public, anon, authenticated;
grant execute on function public.get_privacy() to anon, authenticated;
grant execute on function public.admin_set_privacy(jsonb) to authenticated;
