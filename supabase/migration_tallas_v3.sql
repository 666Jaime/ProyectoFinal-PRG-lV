-- 1. Eliminar el índice que bloquea todo el vestido
DROP INDEX IF EXISTS idx_reservas_vestido_activo;

-- 2. Crear el nuevo índice que bloquea por talla
CREATE UNIQUE INDEX idx_reservas_vestido_talla_activa
ON public.reservas (vestido_id, talla)
WHERE vestido_id IS NOT NULL 
  AND talla IS NOT NULL 
  AND estado IN ('pendiente', 'confirmada');

-- 3. Añadir columna tallas_ocupadas a vestidos
ALTER TABLE public.vestidos ADD COLUMN IF NOT EXISTS tallas_ocupadas text[] DEFAULT '{}';

-- 4. Reemplazar el trigger para calcular tallas_ocupadas y disponibilidad
CREATE OR REPLACE FUNCTION public.actualizar_disponibilidad_vestido()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_vestido_id uuid;
  v_tallas_ocupadas text[];
  v_tallas_totales text[];
BEGIN
  v_vestido_id := coalesce(
    case when TG_OP = 'DELETE' then old.vestido_id else new.vestido_id end,
    old.vestido_id
  );

  IF v_vestido_id IS NULL THEN
    RETURN coalesce(new, old);
  END IF;

  -- Calcular todas las tallas ocupadas para este vestido
  SELECT array_agg(talla) INTO v_tallas_ocupadas
  FROM public.reservas
  WHERE vestido_id = v_vestido_id
    AND estado IN ('pendiente', 'confirmada')
    AND talla IS NOT NULL;
    
  IF v_tallas_ocupadas IS NULL THEN
    v_tallas_ocupadas := '{}';
  END IF;

  -- Obtener las tallas totales del vestido
  SELECT tallas INTO v_tallas_totales
  FROM public.vestidos
  WHERE id = v_vestido_id;

  -- Actualizar vestido
  UPDATE public.vestidos
  SET 
    tallas_ocupadas = v_tallas_ocupadas,
    disponible = (cardinality(v_tallas_totales) > cardinality(v_tallas_ocupadas))
  WHERE id = v_vestido_id;

  RETURN coalesce(new, old);
END;
$$;

-- Forzar actualizacion para las reservas existentes
DO $$
DECLARE
  v_reserva record;
BEGIN
  -- Trigger actualizacion de disponibilidad para todos los vestidos con reservas
  FOR v_reserva IN SELECT DISTINCT vestido_id FROM public.reservas WHERE vestido_id IS NOT NULL LOOP
    UPDATE public.vestidos SET actualizado_en = now() WHERE id = v_reserva.vestido_id;
  END LOOP;
END;
$$;

-- 5. Actualizar la RPC crear_reserva_exclusiva para verificar solo la talla
CREATE OR REPLACE FUNCTION public.crear_reserva_exclusiva(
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
RETURNS SETOF public.reservas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vestido      public.vestidos%rowtype;
  v_cliente_id   uuid;
  v_reserva      public.reservas%rowtype;
BEGIN
  IF p_tipo_servicio NOT IN ('alquiler', 'compra') THEN
    RAISE EXCEPTION 'Tipo de servicio no válido.';
  END IF;

  IF p_vestido_id IS NOT NULL THEN
    SELECT * INTO v_vestido
    FROM public.vestidos
    WHERE id = p_vestido_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El vestido seleccionado no existe.';
    END IF;

    IF p_talla IS NOT NULL AND p_talla = ANY(v_vestido.tallas_ocupadas) THEN
      RAISE EXCEPTION 'La talla % de este vestido ya no está disponible.', p_talla;
    END IF;

    p_vestido_nombre := v_vestido.nombre;
  END IF;

  SELECT id INTO v_cliente_id
  FROM public.clientes
  WHERE email = p_email AND telefono = p_telefono;

  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (nombre_completo, email, telefono)
    VALUES (p_nombre_cliente, p_email, p_telefono)
    RETURNING id INTO v_cliente_id;
  ELSE
    UPDATE public.clientes
    SET nombre_completo = p_nombre_cliente,
        actualizado_en = now()
    WHERE id = v_cliente_id;
  END IF;

  INSERT INTO public.reservas (
    cliente_id, nombre_cliente, email, telefono,
    vestido_id, vestido_nombre,
    tipo_servicio, estado,
    talla, fecha_evento, forma_pago, adelanto, mensaje
  ) VALUES (
    v_cliente_id, p_nombre_cliente, p_email, p_telefono,
    p_vestido_id, p_vestido_nombre,
    p_tipo_servicio, 'pendiente',
    p_talla, p_fecha_evento, p_forma_pago, p_adelanto, p_mensaje
  )
  RETURNING * INTO v_reserva;

  INSERT INTO public.reserva_historial (reserva_id, estado_anterior, estado_nuevo, comentario)
  VALUES (v_reserva.id, NULL, 'pendiente', 'Reserva creada por el cliente desde el catálogo.');

  RETURN NEXT v_reserva;
  RETURN;
END;
$$;
