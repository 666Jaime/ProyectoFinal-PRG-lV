// =====================================================
// TIPOS DE CATEGORÍA Y SERVICIO
// =====================================================
export type CategoriaVestido =
  | 'noche'
  | 'novia'
  | 'coctel'
  | 'casual'
  | 'quinceañera';

export type TipoServicio = 'venta' | 'alquiler' | 'ambos';

export type EstadoReserva = 'pendiente' | 'confirmada' | 'cancelada' | 'entregada';

// =====================================================
// VESTIDO
// =====================================================
export interface Vestido {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: CategoriaVestido;
  tipo: TipoServicio;
  precio_alquiler?: number;
  precio_venta?: number;
  tallas: string[];
  tallas_ocupadas?: string[];
  imagen_url: string;
  es_destacado: boolean;
  disponible: boolean;
  activo?: boolean;
  color?: string;
  material?: string;
  creado_en?: string;
}

// =====================================================
// RESERVA 
// =====================================================
export interface Reserva {
  id: string;
  nombre_cliente: string;
  email: string;
  telefono: string;
  tipo_servicio: 'alquiler' | 'compra';
  vestido_id?: string | null;
  vestido_nombre?: string;       // viene del join con vestidos
  talla?: string | null;
  fecha_evento?: string | null;
  forma_pago?: string | null;
  adelanto?: number | null;
  mensaje?: string | null;
  estado: EstadoReserva;
  creado_en: string;
}
