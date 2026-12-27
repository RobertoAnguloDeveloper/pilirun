-- Aplicar solo en una base exclusiva del piloto. El servidor es el único cliente.
begin;
create table if not exists public.pili_blocks (
 profile text not null check(profile in ('home','star')),
 id text not null check(id ~ '^[a-f0-9]{64}$'),
 payload text not null,
 created_at timestamptz not null default now(),
 primary key(profile,id)
);
create table if not exists public.pili_heads (
 profile text primary key check(profile in ('home','star')),
 version integer not null check(version>0),
 blocks jsonb not null check(jsonb_typeof(blocks)='array')
);
alter table public.pili_blocks enable row level security;
alter table public.pili_heads enable row level security;
revoke all on public.pili_blocks,public.pili_heads from anon,authenticated,public;
grant select,insert on public.pili_blocks to service_role;
grant select,insert,update on public.pili_heads to service_role;
-- Sustituir el marcador por la huella SHA-256 hexadecimal del secreto del servidor.
-- El token de acceso nunca se almacena en el cliente ni en la base.
create schema if not exists pili_private;
revoke all on schema pili_private from public;
grant usage on schema pili_private to anon;
create or replace function pili_private.allowed() returns boolean
language sql stable security invoker set search_path='' as $$
 select coalesce(encode(sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-pili-server','UTF8')),'hex') = '__SERVER_DIGEST__',false)
$$;
revoke all on function pili_private.allowed() from public;
grant execute on function pili_private.allowed() to anon;
grant select,insert on public.pili_blocks to anon;
grant select,insert,update on public.pili_heads to anon;
create policy family_blocks on public.pili_blocks for all to anon
 using ((select pili_private.allowed())) with check ((select pili_private.allowed()));
create policy family_heads on public.pili_heads for all to anon
 using ((select pili_private.allowed())) with check ((select pili_private.allowed()));
commit;
