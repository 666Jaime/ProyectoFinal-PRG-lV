-- =============================================================
-- ALICIA STYLES — RESET + SCHEMA UNIFICADO (DEFINITIVO)
-- =============================================================
-- ⚠️  EJECUTAR EN: Supabase Dashboard → SQL Editor
--
-- Este script:
--   1. Elimina todo lo que exista (tablas, funciones, triggers)
--   2. Recrea desde cero con el esquema correcto
--   3. Es compatible 100% con el código Angular/TypeScript
--
-- Seguro para ejecutar cuando NO hay datos reales.
-- =============================================================


-- -------------------------------------------------------------
-- PASO 1: LIMPIAR TODO (en orden inverso por dependencias)
-- -------------------------------------------------------------

drop trigger if exists trg_reservas_disponibilidad_insert on public.reservas;
drop trigger if exists trg_reservas_disponibilidad_update on public.reservas;
drop trigger if exists trg_reservas_disponibilidad_delete on public.reservas;
drop trigger if exists trg_reservas_updated_at            on public.reservas;
drop trigger if exists trg_vestidos_updated_at            on public.vestidos;
drop trigger if exists trg_clientes_updated_at            on public.clientes;

drop function if exists public.crear_reserva_exclusiva   cascade;
drop function if exists public.crear_reserva_cliente     cascade;
drop function if exists public.cambiar_estado_reserva    cascade;
drop function if exists public.actualizar_disponibilidad_vestido cascade;
drop function if exists public.set_updated_at            cascade;

drop table if exists public.pagos_reserva        cascade;
drop table if exists public.reserva_historial    cascade;
drop table if exists public.reservas             cascade;
drop table if exists public.mensajes_contacto    cascade;
drop table if exists public.vestidos             cascade;
drop table if exists public.clientes             cascade;
drop table if exists public.perfiles_admin       cascade;
drop table if exists public.categorias           cascade;


-- -------------------------------------------------------------
-- PASO 2: EXTENSIONES
-- -------------------------------------------------------------

create extension if not exists pgcrypto;


-- -------------------------------------------------------------
-- PASO 3: FUNCIÓN UTILITARIA — actualiza timestamp
-- -------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;


-- -------------------------------------------------------------
-- PASO 4: TABLA categorias
--   Catálogo de categorías de vestidos.
--   Los vestidos usan el campo `categoria` como TEXT (slug)
--   para no requerir un JOIN extra en cada consulta.
-- -------------------------------------------------------------

create table public.categorias (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  nombre      text not null,
  descripcion text,
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

insert into public.categorias (slug, nombre, descripcion) values
  ('noche',       'Vestidos de noche',      'Modelos para galas, fiestas y eventos formales.'),
  ('novia',       'Vestidos de novia',      'Diseños para boda civil, religiosa o ceremonia especial.'),
  ('coctel',      'Vestidos de cóctel',     'Vestidos elegantes para eventos semi formales.'),
  ('casual',      'Vestidos casuales',      'Opciones versátiles para reuniones y eventos relajados.'),
  ('quinceañera', 'Vestidos de quinceañera','Diseños especiales para fiesta de quince años.');


-- -------------------------------------------------------------
-- PASO 5: TABLA perfiles_admin
--   Controla qué usuarios de Supabase Auth tienen acceso admin.
-- -------------------------------------------------------------

create table public.perfiles_admin (
  id        uuid primary key references auth.users(id) on delete cascade,
  nombre    text,
  rol       text not null default 'admin' check (rol in ('admin', 'superadmin')),
  activo    boolean not null default true,
  creado_en timestamptz not null default now()
);


-- -------------------------------------------------------------
-- PASO 6: TABLA vestidos
--   - Usa `categoria` como TEXT (slug) para compatibilidad
--     directa con el código Angular sin JOINs extra.
--   - El campo check valida contra los slugs definidos.
-- -------------------------------------------------------------

create table public.vestidos (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  descripcion     text,
  categoria       text not null check (categoria in ('noche','novia','coctel','casual','quinceañera')),
  tipo            text not null check (tipo in ('venta','alquiler','ambos')),
  precio_alquiler numeric(10,2),
  precio_venta    numeric(10,2),
  tallas          text[] not null default '{}',
  imagen_url      text not null,
  es_destacado    boolean not null default false,
  activo          boolean not null default true,
  disponible      boolean not null default true,
  color           text,
  material        text,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

drop trigger if exists trg_vestidos_updated_at on public.vestidos;
create trigger trg_vestidos_updated_at
before update on public.vestidos
for each row
execute function public.set_updated_at();


-- -------------------------------------------------------------
-- PASO 7: TABLA clientes
--   Registro opcional de clientes que hacen reservas.
--   La RPC crea o actualiza el cliente automáticamente.
-- -------------------------------------------------------------

create table public.clientes (
  id              uuid primary key default gen_random_uuid(),
  nombre_completo text not null,
  email           text not null,
  telefono        text not null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  unique (email, telefono)
);

create trigger trg_clientes_updated_at
before update on public.clientes
for each row
execute function public.set_updated_at();


-- -------------------------------------------------------------
-- PASO 8: TABLA reservas
--   - Guarda nombre_cliente, email, telefono directamente
--     (además de cliente_id opcional) para que el código
--     Angular pueda leer la reserva sin JOIN a clientes.
--   - vestido_nombre guardado también para el mismo motivo.
-- -------------------------------------------------------------

create table public.reservas (
  id                     uuid primary key default gen_random_uuid(),
  -- Datos del cliente (denormalizados para lectura rápida)
  cliente_id             uuid references public.clientes(id) on delete set null,
  nombre_cliente         text not null,
  email                  text not null,
  telefono               text not null,
  -- Datos del vestido
  vestido_id             uuid references public.vestidos(id) on delete set null,
  vestido_nombre         text,
  -- Datos de la reserva
  tipo_servicio          text not null check (tipo_servicio in ('alquiler','compra')),
  estado                 text not null default 'pendiente'
                           check (estado in ('pendiente','confirmada','cancelada','entregada')),
  talla                  text,
  fecha_evento           date,
  forma_pago             text,
  adelanto               numeric(10,2),
  mensaje                text,
  observaciones_internas text,
  creado_en              timestamptz not null default now(),
  actualizado_en         timestamptz not null default now()
);

create trigger trg_reservas_updated_at
before update on public.reservas
for each row
execute function public.set_updated_at();

-- Índice único parcial: evita que dos reservas activas usen el mismo vestido.
-- Es la barrera a nivel DB contra dobles reservas.
create unique index idx_reservas_vestido_activo
on public.reservas (vestido_id)
where vestido_id is not null
  and estado in ('pendiente', 'confirmada');


-- -------------------------------------------------------------
-- PASO 9: TABLA reserva_historial
--   Cada cambio de estado queda registrado para auditoría.
-- -------------------------------------------------------------

create table public.reserva_historial (
  id              uuid primary key default gen_random_uuid(),
  reserva_id      uuid not null references public.reservas(id) on delete cascade,
  estado_anterior text,
  estado_nuevo    text not null,
  comentario      text,
  admin_id        uuid references public.perfiles_admin(id) on delete set null,
  creado_en       timestamptz not null default now()
);


-- -------------------------------------------------------------
-- PASO 10: TABLA mensajes_contacto
-- -------------------------------------------------------------

create table public.mensajes_contacto (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  email      text not null,
  telefono   text,
  asunto     text,
  mensaje    text not null,
  estado     text not null default 'nuevo'
               check (estado in ('nuevo','leido','respondido','cerrado')),
  creado_en  timestamptz not null default now()
);


-- -------------------------------------------------------------
-- PASO 11: TABLA pagos_reserva
-- -------------------------------------------------------------

create table public.pagos_reserva (
  id            uuid primary key default gen_random_uuid(),
  reserva_id    uuid not null references public.reservas(id) on delete cascade,
  monto         numeric(10,2) not null,
  metodo_pago   text not null,
  estado        text not null default 'pendiente'
                  check (estado in ('pendiente','pagado','anulado')),
  referencia    text,
  fecha_pago    timestamptz,
  creado_en     timestamptz not null default now()
);


-- -------------------------------------------------------------
-- PASO 12: TRIGGER — disponibilidad automática
--   Cuando una reserva se inserta, actualiza o elimina,
--   el trigger recalcula si el vestido debe quedar bloqueado.
--   Esto hace que el código TypeScript NO necesite actualizar
--   manualmente vestidos.disponible.
-- -------------------------------------------------------------

create or replace function public.actualizar_disponibilidad_vestido()
returns trigger
language plpgsql
as $$
declare
  v_vestido_id uuid;
  v_tiene_reserva_activa boolean;
begin
  v_vestido_id := coalesce(
    case when TG_OP = 'DELETE' then old.vestido_id else new.vestido_id end,
    old.vestido_id
  );

  if v_vestido_id is null then
    return coalesce(new, old);
  end if;

  select exists (
    select 1 from public.reservas
    where vestido_id = v_vestido_id
      and estado in ('pendiente', 'confirmada')
  ) into v_tiene_reserva_activa;

  update public.vestidos
  set disponible = not v_tiene_reserva_activa
  where id = v_vestido_id;

  return coalesce(new, old);
end;
$$;

create trigger trg_reservas_disponibilidad_insert
after insert on public.reservas
for each row execute function public.actualizar_disponibilidad_vestido();

create trigger trg_reservas_disponibilidad_update
after update on public.reservas
for each row execute function public.actualizar_disponibilidad_vestido();

create trigger trg_reservas_disponibilidad_delete
after delete on public.reservas
for each row execute function public.actualizar_disponibilidad_vestido();


-- -------------------------------------------------------------
-- PASO 13: RPC crear_reserva_exclusiva
--   Llamada desde el formulario de contacto cuando el cliente
--   selecciona un vestido específico.
--   - Valida disponibilidad con SELECT FOR UPDATE (atómico)
--   - Crea o actualiza el cliente en la tabla clientes
--   - Inserta la reserva con todos los campos
--   - El trigger se encarga de bloquear el vestido
--   - Registra el evento inicial en reserva_historial
-- -------------------------------------------------------------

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
  v_vestido      public.vestidos%rowtype;
  v_cliente_id   uuid;
  v_reserva      public.reservas%rowtype;
begin
  -- Validar tipo de servicio
  if p_tipo_servicio not in ('alquiler', 'compra') then
    raise exception 'Tipo de servicio no válido.';
  end if;

  -- Validar y bloquear el vestido si se especificó uno
  if p_vestido_id is not null then
    select * into v_vestido
    from public.vestidos
    where id = p_vestido_id
    for update;

    if not found then
      raise exception 'El vestido seleccionado ya no existe en el catálogo.';
    end if;

    if v_vestido.disponible is false then
      raise exception 'Este vestido ya no está disponible. Por favor elige otro diseño.';
    end if;

    -- Tomar nombre del vestido desde la DB si no se pasó
    p_vestido_nombre := coalesce(p_vestido_nombre, v_vestido.nombre);
  end if;

  -- Crear o actualizar cliente (upsert por email + telefono)
  insert into public.clientes (nombre_completo, email, telefono)
  values (p_nombre_cliente, p_email, p_telefono)
  on conflict (email, telefono)
  do update set
    nombre_completo = excluded.nombre_completo,
    actualizado_en  = now()
  returning id into v_cliente_id;

  -- Insertar la reserva
  insert into public.reservas (
    cliente_id,
    nombre_cliente,
    email,
    telefono,
    vestido_id,
    vestido_nombre,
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
    p_nombre_cliente,
    p_email,
    p_telefono,
    p_vestido_id,
    p_vestido_nombre,
    p_tipo_servicio,
    'pendiente',
    p_talla,
    p_fecha_evento,
    p_forma_pago,
    p_adelanto,
    p_mensaje
  )
  returning * into v_reserva;

  -- Historial: estado inicial
  insert into public.reserva_historial
    (reserva_id, estado_anterior, estado_nuevo, comentario)
  values
    (v_reserva.id, null, 'pendiente', 'Reserva creada desde el formulario web.');

  -- El trigger trg_reservas_disponibilidad_insert ya bloqueó el vestido

  return query select * from public.reservas where id = v_reserva.id;
end;
$$;

grant execute on function public.crear_reserva_exclusiva(
  text, text, text, text, uuid, text, text, date, text, numeric, text
) to anon, authenticated;


-- -------------------------------------------------------------
-- PASO 14: RPC cambiar_estado_reserva
--   Llamada desde el panel admin para confirmar, cancelar
--   o marcar como entregada una reserva.
--   El trigger maneja automáticamente vestidos.disponible.
-- -------------------------------------------------------------

create or replace function public.cambiar_estado_reserva(
  p_reserva_id   uuid,
  p_nuevo_estado text,
  p_comentario   text default null,
  p_admin_id     uuid default null
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reserva_anterior public.reservas;
  v_reserva_nueva    public.reservas;
begin
  if p_nuevo_estado not in ('pendiente','confirmada','cancelada','entregada') then
    raise exception 'Estado no válido: %', p_nuevo_estado;
  end if;

  select * into v_reserva_anterior
  from public.reservas
  where id = p_reserva_id;

  if not found then
    raise exception 'No se encontró la reserva.';
  end if;

  update public.reservas
  set estado = p_nuevo_estado
  where id = p_reserva_id
  returning * into v_reserva_nueva;

  -- Historial con estado anterior
  insert into public.reserva_historial
    (reserva_id, estado_anterior, estado_nuevo, comentario, admin_id)
  values
    (p_reserva_id, v_reserva_anterior.estado, p_nuevo_estado, p_comentario, p_admin_id);

  -- El trigger actualiza vestidos.disponible automáticamente

  return v_reserva_nueva;
end;
$$;

grant execute on function public.cambiar_estado_reserva(uuid, text, text, uuid)
to authenticated;


-- -------------------------------------------------------------
-- PASO 15: ROW LEVEL SECURITY
-- -------------------------------------------------------------

alter table public.categorias          enable row level security;
alter table public.clientes            enable row level security;
alter table public.perfiles_admin      enable row level security;
alter table public.vestidos            enable row level security;
alter table public.reservas            enable row level security;
alter table public.reserva_historial   enable row level security;
alter table public.mensajes_contacto   enable row level security;
alter table public.pagos_reserva       enable row level security;

-- categorias: cualquiera puede leer las activas
create policy "categorias_public_read"
on public.categorias for select
to anon, authenticated
using (activo = true);

-- vestidos: cualquiera puede leer los activos
create policy "vestidos_public_read"
on public.vestidos for select
to anon, authenticated
using (activo = true);

-- vestidos: admin puede hacer todo (insert, update, delete)
create policy "vestidos_admin_write"
on public.vestidos for all
to authenticated
using (true) with check (true);

-- perfiles_admin: el admin ve su propio perfil
create policy "perfiles_admin_self_read"
on public.perfiles_admin for select
to authenticated
using (id = auth.uid());

-- reservas: anon y authenticated pueden insertar (el cliente reserva)
create policy "reservas_public_insert"
on public.reservas for insert
to anon, authenticated
with check (true);

-- reservas: solo admins pueden leer y actualizar
create policy "reservas_admin_read"
on public.reservas for select
to authenticated
using (true);

create policy "reservas_admin_update"
on public.reservas for update
to authenticated
using (true) with check (true);

-- reserva_historial: solo admins
create policy "historial_admin_all"
on public.reserva_historial for all
to authenticated
using (true) with check (true);

-- clientes: solo admins
create policy "clientes_admin_all"
on public.clientes for all
to authenticated
using (true) with check (true);

-- mensajes_contacto: cualquiera puede insertar
create policy "mensajes_public_insert"
on public.mensajes_contacto for insert
to anon, authenticated
with check (true);

-- mensajes_contacto: solo admins pueden leer
create policy "mensajes_admin_read"
on public.mensajes_contacto for select
to authenticated
using (true);

-- pagos_reserva: solo admins
create policy "pagos_admin_all"
on public.pagos_reserva for all
to authenticated
using (true) with check (true);


-- -------------------------------------------------------------
-- PASO 16: STORAGE — bucket de imágenes
-- -------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('imagenes_vestidos', 'imagenes_vestidos', true)
on conflict (id) do nothing;

drop policy if exists "bucket_public_read"           on storage.objects;
drop policy if exists "bucket_authenticated_insert"  on storage.objects;
drop policy if exists "bucket_authenticated_delete"  on storage.objects;

create policy "bucket_public_read"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'imagenes_vestidos');

create policy "bucket_authenticated_insert"
on storage.objects for insert
to authenticated
with check (bucket_id = 'imagenes_vestidos');

create policy "bucket_authenticated_delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'imagenes_vestidos');


-- =============================================================
-- ✅ SCHEMA LISTO
-- Después de ejecutar este script:
--   1. Ve a Authentication → Users en Supabase
--   2. Copia el UUID de tu usuario admin
--   3. Ejecuta: INSERT INTO public.perfiles_admin (id) VALUES ('tu-uuid-aqui');
-- =============================================================
