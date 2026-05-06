alter table public.reservas
add column if not exists vestido_id uuid references public.vestidos(id) on delete set null;

alter table public.reservas
add column if not exists estado text not null default 'pendiente'
check (estado in ('pendiente', 'confirmada', 'cancelada'));

create or replace function public.crear_reserva_exclusiva(
  p_nombre_cliente text,
  p_email text,
  p_telefono text,
  p_tipo_servicio text,
  p_vestido_id uuid default null,
  p_vestido_nombre text default null,
  p_talla text default null,
  p_fecha_evento date default null,
  p_forma_pago text default null,
  p_adelanto numeric default null,
  p_mensaje text default null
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
  if p_tipo_servicio not in ('alquiler', 'compra') then
    raise exception 'El tipo de servicio no es válido.';
  end if;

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

    p_vestido_nombre := coalesce(p_vestido_nombre, v_vestido.nombre);
  end if;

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
  returning *
  into v_reserva;

  if p_vestido_id is not null then
    update public.vestidos
    set disponible = false
    where id = p_vestido_id;
  end if;

  return query
  select *
  from public.reservas
  where id = v_reserva.id;
end;
$$;

create or replace function public.actualizar_estado_reserva(
  p_reserva_id uuid,
  p_estado text,
  p_liberar_vestido boolean default false
)
returns public.reservas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reserva public.reservas%rowtype;
begin
  if p_estado not in ('pendiente', 'confirmada', 'cancelada') then
    raise exception 'El estado de la reserva no es válido.';
  end if;

  update public.reservas
  set estado = p_estado
  where id = p_reserva_id
  returning *
  into v_reserva;

  if not found then
    raise exception 'No se encontró la reserva que intentas actualizar.';
  end if;

  if v_reserva.vestido_id is not null then
    if p_estado = 'cancelada' or p_liberar_vestido then
      update public.vestidos
      set disponible = true
      where id = v_reserva.vestido_id;
    else
      update public.vestidos
      set disponible = false
      where id = v_reserva.vestido_id;
    end if;
  end if;

  return v_reserva;
end;
$$;

grant execute on function public.crear_reserva_exclusiva(
  text,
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

grant execute on function public.actualizar_estado_reserva(
  uuid,
  text,
  boolean
) to authenticated;
