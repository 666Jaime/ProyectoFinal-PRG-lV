create extension if not exists pgcrypto;

create table if not exists public.vestidos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text,
  categoria text not null check (categoria in ('noche', 'novia', 'coctel', 'casual', 'quinceañera')),
  tipo text not null check (tipo in ('venta', 'alquiler', 'ambos')),
  precio_alquiler numeric(10, 2),
  precio_venta numeric(10, 2),
  tallas text[] not null default '{}',
  imagen_url text not null,
  es_destacado boolean not null default false,
  disponible boolean not null default true,
  color text,
  material text,
  creado_en timestamptz not null default now()
);

create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  nombre_cliente text not null,
  email text not null,
  telefono text not null,
  tipo_servicio text not null check (tipo_servicio in ('alquiler', 'compra')),
  vestido_nombre text,
  talla text,
  fecha_evento date,
  forma_pago text,
  adelanto numeric(10, 2),
  mensaje text,
  creado_en timestamptz not null default now()
);

create table if not exists public.mensajes_contacto (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  email text not null,
  telefono text,
  asunto text,
  mensaje text not null,
  creado_en timestamptz not null default now()
);

alter table public.vestidos enable row level security;
alter table public.reservas enable row level security;
alter table public.mensajes_contacto enable row level security;

drop policy if exists "vestidos_public_read" on public.vestidos;
create policy "vestidos_public_read"
on public.vestidos
for select
to anon, authenticated
using (true);

drop policy if exists "vestidos_authenticated_insert" on public.vestidos;
create policy "vestidos_authenticated_insert"
on public.vestidos
for insert
to authenticated
with check (true);

drop policy if exists "vestidos_authenticated_delete" on public.vestidos;
create policy "vestidos_authenticated_delete"
on public.vestidos
for delete
to authenticated
using (true);

drop policy if exists "reservas_public_insert" on public.reservas;
create policy "reservas_public_insert"
on public.reservas
for insert
to anon, authenticated
with check (true);

drop policy if exists "reservas_authenticated_read" on public.reservas;
create policy "reservas_authenticated_read"
on public.reservas
for select
to authenticated
using (true);

drop policy if exists "mensajes_public_insert" on public.mensajes_contacto;
create policy "mensajes_public_insert"
on public.mensajes_contacto
for insert
to anon, authenticated
with check (true);

drop policy if exists "mensajes_authenticated_read" on public.mensajes_contacto;
create policy "mensajes_authenticated_read"
on public.mensajes_contacto
for select
to authenticated
using (true);

insert into storage.buckets (id, name, public)
values ('imagenes_vestidos', 'imagenes_vestidos', true)
on conflict (id) do nothing;

drop policy if exists "bucket_public_read" on storage.objects;
create policy "bucket_public_read"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'imagenes_vestidos');

drop policy if exists "bucket_authenticated_insert" on storage.objects;
create policy "bucket_authenticated_insert"
on storage.objects
for insert
to authenticated
with check (bucket_id = 'imagenes_vestidos');

drop policy if exists "bucket_authenticated_delete" on storage.objects;
create policy "bucket_authenticated_delete"
on storage.objects
for delete
to authenticated
using (bucket_id = 'imagenes_vestidos');
