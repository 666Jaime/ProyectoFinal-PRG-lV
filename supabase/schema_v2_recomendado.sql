-- =========================================================
-- ALICIA STYLES - ESQUEMA V2 RECOMENDADO
-- =========================================================
-- Este archivo está pensado para una base de datos más ordenada,
-- con control real de reservas, administración y seguimiento.
--
-- Tablas incluidas:
-- 1. categorias
-- 2. clientes
-- 3. perfiles_admin
-- 4. vestidos
-- 5. reservas
-- 6. reserva_historial
-- 7. mensajes_contacto
-- 8. pagos_reserva
--
-- Si estás empezando y no tienes datos importantes:
-- puedes recrear la base usando este esquema.
--
-- Si ya tienes datos reales:
-- usa este archivo como guía y migra por partes.
-- =========================================================

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nombre text not null,
  descripcion text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

insert into public.categorias (slug, nombre, descripcion)
values
  ('noche', 'Vestidos de noche', 'Modelos para galas, fiestas y eventos formales.'),
  ('novia', 'Vestidos de novia', 'Diseños para boda civil, religiosa o ceremonia especial.'),
  ('coctel', 'Vestidos de cóctel', 'Vestidos elegantes para eventos semi formales.'),
  ('casual', 'Vestidos casuales', 'Opciones versátiles para reuniones y eventos relajados.'),
  ('quinceanera', 'Vestidos de quinceañera', 'Diseños especiales para fiesta de quince años.')
on conflict (slug) do nothing;

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre_completo text not null,
  email text not null,
  telefono text not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (email, telefono)
);

drop trigger if exists trg_clientes_updated_at on public.clientes;
create trigger trg_clientes_updated_at
before update on public.clientes
for each row
execute function public.set_updated_at();

create table if not exists public.perfiles_admin (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text,
  rol text not null default 'admin' check (rol in ('admin', 'superadmin')),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table if not exists public.vestidos (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid references public.categorias(id) on delete set null,
  nombre text not null,
  descripcion text,
  tipo text not null check (tipo in ('venta', 'alquiler', 'ambos')),
  precio_alquiler numeric(10,2),
  precio_venta numeric(10,2),
  tallas text[] not null default '{}',
  imagen_url text not null,
  es_destacado boolean not null default false,
  activo boolean not null default true,
  disponible boolean not null default true,
  color text,
  material text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

drop trigger if exists trg_vestidos_updated_at on public.vestidos;
create trigger trg_vestidos_updated_at
before update on public.vestidos
for each row
execute function public.set_updated_at();

create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  vestido_id uuid references public.vestidos(id) on delete restrict,
  tipo_servicio text not null check (tipo_servicio in ('alquiler', 'compra')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmada', 'cancelada', 'entregada')),
  talla text,
  fecha_evento date,
  forma_pago text,
  adelanto numeric(10,2),
  mensaje text,
  observaciones_internas text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

drop trigger if exists trg_reservas_updated_at on public.reservas;
create trigger trg_reservas_updated_at
before update on public.reservas
for each row
execute function public.set_updated_at();

-- Evita que dos reservas activas usen el mismo vestido al mismo tiempo.
create unique index if not exists idx_reservas_vestido_activo
on public.reservas (vestido_id)
where vestido_id is not null and estado in ('pendiente', 'confirmada');

create table if not exists public.reserva_historial (
  id uuid primary key default gen_random_uuid(),
  reserva_id uuid not null references public.reservas(id) on delete cascade,
  estado_anterior text,
  estado_nuevo text not null,
  comentario text,
  admin_id uuid references public.perfiles_admin(id) on delete set null,
  creado_en timestamptz not null default now()
);

create table if not exists public.mensajes_contacto (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  nombre text not null,
  email text not null,
  telefono text,
  asunto text,
  mensaje text not null,
  estado text not null default 'nuevo' check (estado in ('nuevo', 'leido', 'respondido', 'cerrado')),
  creado_en timestamptz not null default now()
);

create table if not exists public.pagos_reserva (
  id uuid primary key default gen_random_uuid(),
  reserva_id uuid not null references public.reservas(id) on delete cascade,
  monto numeric(10,2) not null,
  metodo_pago text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'anulado')),
  referencia text,
  fecha_pago timestamptz,
  creado_en timestamptz not null default now()
);

create or replace function public.actualizar_disponibilidad_vestido()
returns trigger
language plpgsql
as $$
declare
  v_vestido_id uuid;
  v_tiene_reserva_activa boolean;
begin
  v_vestido_id := coalesce(new.vestido_id, old.vestido_id);

  if v_vestido_id is null then
    return coalesce(new, old);
  end if;

  select exists (
    select 1
    from public.reservas
    where vestido_id = v_vestido_id
      and estado in ('pendiente', 'confirmada')
  )
  into v_tiene_reserva_activa;

  update public.vestidos
  set disponible = not v_tiene_reserva_activa
  where id = v_vestido_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_reservas_disponibilidad_insert on public.reservas;
create trigger trg_reservas_disponibilidad_insert
after insert on public.reservas
for each row
execute function public.actualizar_disponibilidad_vestido();

drop trigger if exists trg_reservas_disponibilidad_update on public.reservas;
create trigger trg_reservas_disponibilidad_update
after update on public.reservas
for each row
execute function public.actualizar_disponibilidad_vestido();

drop trigger if exists trg_reservas_disponibilidad_delete on public.reservas;
create trigger trg_reservas_disponibilidad_delete
after delete on public.reservas
for each row
execute function public.actualizar_disponibilidad_vestido();

create or replace function public.crear_reserva_cliente(
  p_nombre_completo text,
  p_email text,
  p_telefono text,
  p_vestido_id uuid,
  p_tipo_servicio text,
  p_talla text default null,
  p_fecha_evento date default null,
  p_forma_pago text default null,
  p_adelanto numeric default null,
  p_mensaje text default null
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente_id uuid;
  v_reserva public.reservas;
begin
  if p_tipo_servicio not in ('alquiler', 'compra') then
    raise exception 'Tipo de servicio no válido.';
  end if;

  insert into public.clientes (nombre_completo, email, telefono)
  values (p_nombre_completo, p_email, p_telefono)
  on conflict (email, telefono)
  do update set
    nombre_completo = excluded.nombre_completo,
    actualizado_en = now()
  returning id into v_cliente_id;

  insert into public.reservas (
    cliente_id,
    vestido_id,
    tipo_servicio,
    estado,
    talla,
    fecha_evento,
    forma_pago,
    adelanto,
    mensaje
  )
  values (
    v_cliente_id,
    p_vestido_id,
    p_tipo_servicio,
    'pendiente',
    p_talla,
    p_fecha_evento,
    p_forma_pago,
    p_adelanto,
    p_mensaje
  )
  returning * into v_reserva;

  insert into public.reserva_historial (
    reserva_id,
    estado_anterior,
    estado_nuevo,
    comentario
  )
  values (
    v_reserva.id,
    null,
    'pendiente',
    'Reserva creada desde la web'
  );

  return v_reserva;
end;
$$;

create or replace function public.cambiar_estado_reserva(
  p_reserva_id uuid,
  p_nuevo_estado text,
  p_comentario text default null,
  p_admin_id uuid default null
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reserva_actual public.reservas;
  v_reserva_nueva public.reservas;
begin
  if p_nuevo_estado not in ('pendiente', 'confirmada', 'cancelada', 'entregada') then
    raise exception 'Estado no válido.';
  end if;

  select *
  into v_reserva_actual
  from public.reservas
  where id = p_reserva_id;

  if not found then
    raise exception 'No se encontró la reserva.';
  end if;

  update public.reservas
  set estado = p_nuevo_estado
  where id = p_reserva_id
  returning * into v_reserva_nueva;

  insert into public.reserva_historial (
    reserva_id,
    estado_anterior,
    estado_nuevo,
    comentario,
    admin_id
  )
  values (
    p_reserva_id,
    v_reserva_actual.estado,
    p_nuevo_estado,
    p_comentario,
    p_admin_id
  );

  return v_reserva_nueva;
end;
$$;

alter table public.categorias enable row level security;
alter table public.clientes enable row level security;
alter table public.perfiles_admin enable row level security;
alter table public.vestidos enable row level security;
alter table public.reservas enable row level security;
alter table public.reserva_historial enable row level security;
alter table public.mensajes_contacto enable row level security;
alter table public.pagos_reserva enable row level security;

drop policy if exists "categorias_public_read" on public.categorias;
create policy "categorias_public_read"
on public.categorias
for select
to anon, authenticated
using (activo = true);

drop policy if exists "vestidos_public_read" on public.vestidos;
create policy "vestidos_public_read"
on public.vestidos
for select
to anon, authenticated
using (activo = true);

drop policy if exists "vestidos_admin_write" on public.vestidos;
create policy "vestidos_admin_write"
on public.vestidos
for all
to authenticated
using (true)
with check (true);

drop policy if exists "reservas_admin_read" on public.reservas;
create policy "reservas_admin_read"
on public.reservas
for select
to authenticated
using (true);

drop policy if exists "mensajes_contacto_public_insert" on public.mensajes_contacto;
create policy "mensajes_contacto_public_insert"
on public.mensajes_contacto
for insert
to anon, authenticated
with check (true);

drop policy if exists "mensajes_contacto_admin_read" on public.mensajes_contacto;
create policy "mensajes_contacto_admin_read"
on public.mensajes_contacto
for select
to authenticated
using (true);

grant execute on function public.crear_reserva_cliente(
  text,
  text,
  text,
  uuid,
  text,
  text,
  date,
  text,
  numeric,
  text
) to anon, authenticated;

grant execute on function public.cambiar_estado_reserva(
  uuid,
  text,
  text,
  uuid
) to authenticated;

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
