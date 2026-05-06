-- =====================================================================
-- MIGRACIÓN COMPLETA - alicia-styles
-- Aplica este script en: Supabase Dashboard → SQL Editor
-- =====================================================================

-- -------------------------------------------------------
-- 1. TABLA: perfiles_admin
--    Controla qué usuarios tienen acceso al panel admin.
-- -------------------------------------------------------
create table if not exists public.perfiles_admin (
  id   uuid primary key references auth.users(id) on delete cascade,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

alter table public.perfiles_admin enable row level security;

-- Solo los admins autenticados pueden leer su propio perfil
drop policy if exists "admin_self_read" on public.perfiles_admin;
create policy "admin_self_read"
on public.perfiles_admin
for select
to authenticated
using (id = auth.uid());


-- -------------------------------------------------------
-- 2. TABLA: vestidos (asegurar columna activo si no existe)
-- -------------------------------------------------------
alter table public.vestidos
  add column if not exists activo boolean not null default true;


-- -------------------------------------------------------
-- 3. TABLA: reservas — agregar columnas necesarias
-- -------------------------------------------------------
alter table public.reservas
  add column if not exists vestido_id uuid references public.vestidos(id) on delete set null;

-- Agregar estado con soporte a 'entregada'
do $$
begin
  -- Eliminar constraint anterior si existe (para poder recrearla)
  if exists (
    select 1 from information_schema.table_constraints
    where table_name = 'reservas'
      and constraint_name = 'reservas_estado_check'
      and table_schema = 'public'
  ) then
    alter table public.reservas drop constraint reservas_estado_check;
  end if;
end;
$$;

alter table public.reservas
  add column if not exists estado text not null default 'pendiente';

alter table public.reservas
  add constraint reservas_estado_check
  check (estado in ('pendiente', 'confirmada', 'cancelada', 'entregada'));

-- Actualizar policy para que el admin pueda actualizar reservas
drop policy if exists "reservas_authenticated_update" on public.reservas;
create policy "reservas_authenticated_update"
on public.reservas
for update
to authenticated
using (true)
with check (true);


-- -------------------------------------------------------
-- 4. TABLA: reserva_historial
--    Registra los cambios de estado de cada reserva.
-- -------------------------------------------------------
create table if not exists public.reserva_historial (
  id          uuid primary key default gen_random_uuid(),
  reserva_id  uuid not null references public.reservas(id) on delete cascade,
  estado_nuevo text not null,
  comentario  text,
  cambiado_en timestamptz not null default now()
);

alter table public.reserva_historial enable row level security;

drop policy if exists "historial_authenticated_all" on public.reserva_historial;
create policy "historial_authenticated_all"
on public.reserva_historial
for all
to authenticated
using (true)
with check (true);


-- -------------------------------------------------------
-- 5. TABLA: clientes (opcional, para futura referencia)
-- -------------------------------------------------------
create table if not exists public.clientes (
  id    uuid primary key default gen_random_uuid(),
  nombre text not null,
  email text unique not null,
  telefono text,
  creado_en timestamptz not null default now()
);

alter table public.clientes enable row level security;

drop policy if exists "clientes_admin_read" on public.clientes;
create policy "clientes_admin_read"
on public.clientes
for select
to authenticated
using (true);


-- -------------------------------------------------------
-- 6. TABLA: pagos_reserva (opcional, pagos futuros)
-- -------------------------------------------------------
create table if not exists public.pagos_reserva (
  id          uuid primary key default gen_random_uuid(),
  reserva_id  uuid not null references public.reservas(id) on delete cascade,
  monto       numeric(10,2) not null,
  forma_pago  text not null,
  confirmado  boolean not null default false,
  registrado_en timestamptz not null default now()
);

alter table public.pagos_reserva enable row level security;

drop policy if exists "pagos_authenticated_all" on public.pagos_reserva;
create policy "pagos_authenticated_all"
on public.pagos_reserva
for all
to authenticated
using (true)
with check (true);


-- -------------------------------------------------------
-- 7. RPC: crear_reserva_exclusiva
--    Valida disponibilidad, bloquea el vestido y crea la
--    reserva en una sola transacción atómica.
-- -------------------------------------------------------
create or replace function public.crear_reserva_exclusiva(
  p_nombre_cliente text,
  p_email          text,
  p_telefono       text,
  p_tipo_servicio  text,
  p_vestido_id     uuid    default null,
  p_vestido_nombre text    default null,
  p_talla          text    default null,
  p_fecha_evento   date    default null,
  p_forma_pago     text    default null,
  p_adelanto       numeric default null,
  p_mensaje        text    default null
)
returns setof public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vestido public.vestidos%rowtype;
  v_reserva public.reservas%rowtype;
begin
  -- Validar tipo de servicio
  if p_tipo_servicio not in ('alquiler', 'compra') then
    raise exception 'El tipo de servicio no es válido.';
  end if;

  -- Si hay vestido, bloquear fila y verificar disponibilidad
  if p_vestido_id is not null then
    select *
    into v_vestido
    from public.vestidos
    where id = p_vestido_id
    for update;

    if not found then
      raise exception 'El vestido seleccionado ya no existe o fue retirado del catálogo.';
    end if;

    if v_vestido.disponible is false then
      raise exception 'Este vestido ya no está disponible. Por favor elige otro diseño.';
    end if;

    -- Tomar el nombre del vestido desde la DB si no se pasó uno
    p_vestido_nombre := coalesce(p_vestido_nombre, v_vestido.nombre);
  end if;

  -- Insertar la reserva
  insert into public.reservas (
    nombre_cliente,
    email,
    telefono,
    tipo_servicio,
    vestido_id,
    vestido_nombre,
    talla,
    fecha_evento,
    forma_pago,
    adelanto,
    mensaje,
    estado
  )
  values (
    p_nombre_cliente,
    p_email,
    p_telefono,
    p_tipo_servicio,
    p_vestido_id,
    p_vestido_nombre,
    p_talla,
    p_fecha_evento,
    p_forma_pago,
    p_adelanto,
    p_mensaje,
    'pendiente'
  )
  returning * into v_reserva;

  -- Bloquear el vestido para nuevas reservas
  if p_vestido_id is not null then
    update public.vestidos
    set disponible = false
    where id = p_vestido_id;
  end if;

  -- Registrar en historial
  insert into public.reserva_historial (reserva_id, estado_nuevo, comentario)
  values (v_reserva.id, 'pendiente', 'Reserva creada por la clienta desde el formulario de contacto.');

  return query
  select * from public.reservas where id = v_reserva.id;
end;
$$;

-- Permisos: anon y authenticated pueden crear reservas
grant execute on function public.crear_reserva_exclusiva(
  text, text, text, text, uuid, text, text, date, text, numeric, text
) to anon, authenticated;


-- -------------------------------------------------------
-- 8. VESTIDOS: policy para que admin pueda actualizar
--    (liberar disponibilidad al cancelar/entregar reserva)
-- -------------------------------------------------------
drop policy if exists "vestidos_authenticated_update" on public.vestidos;
create policy "vestidos_authenticated_update"
on public.vestidos
for update
to authenticated
using (true)
with check (true);


-- -------------------------------------------------------
-- FIN DE MIGRACIÓN
-- -------------------------------------------------------
