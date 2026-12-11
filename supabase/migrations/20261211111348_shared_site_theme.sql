-- Settings are written through the existing token-protected admin endpoint.
-- Public clients retain SELECT access only under the existing RLS policy.
alter table public.settings
  add column if not exists site_theme text not null default 'default';
