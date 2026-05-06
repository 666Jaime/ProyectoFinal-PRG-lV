import { Injectable, signal } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { EstadoReserva } from '../models/vestido.model';

@Injectable({ providedIn: 'root' })
export class SupabaseService {

  private readonly supabaseUrl = 'https://sdxciuqqsyjyasanvavm.supabase.co';
  private readonly supabaseKey = 'sb_publishable_KSN7EPW7vXrTzwN_htg_IQ_uVw8NsUH';

  private supabase: SupabaseClient;
  private readonly BUCKET = 'imagenes_vestidos';

  currentUser = signal<User | null>(null);

  constructor() {
    this.supabase = createClient(this.supabaseUrl, this.supabaseKey);

    // Recuperar sesión inicial
    this.supabase.auth.getSession().then(({ data }) => {
      this.currentUser.set(data.session?.user || null);
    });

    // Escuchar cambios de autenticación (Login/Logout)
    this.supabase.auth.onAuthStateChange((_event, session) => {
      this.currentUser.set(session?.user || null);
    });
  }

  // ==========================================
  // AUTH
  // ==========================================
  async signIn(email: string, password: string) {
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  async signOut() {
    const { error } = await this.supabase.auth.signOut();
    if (error) throw error;
  }

  /** Obtiene el usuario de la sesión actual desde Supabase (útil en guards al recargar) */
  async getSessionUser(): Promise<User | null> {
    const { data } = await this.supabase.auth.getSession();
    const user = data.session?.user || null;
    this.currentUser.set(user);
    return user;
  }

  /** Verifica si el usuario está en la tabla perfiles_admin con activo = true */
  async isActiveAdmin(userId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('perfiles_admin')
      .select('id')
      .eq('id', userId)
      .eq('activo', true)
      .maybeSingle();

    if (error) {
      console.error('Error validando perfil admin:', error);
      return false;
    }
    return Boolean(data);
  }

  // ==========================================
  // STORAGE (Imágenes)
  // ==========================================
  getImageUrl(path: string): string {
    if (!path) return '';
    return `${this.supabaseUrl}/storage/v1/object/public/${this.BUCKET}/${path}`;
  }

  async uploadImage(file: File, folder: string = 'general'): Promise<string> {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;
    const filePath = `${folder}/${fileName}`;

    const { error } = await this.supabase.storage
      .from(this.BUCKET)
      .upload(filePath, file);

    if (error) throw error;
    return filePath;
  }

  // ==========================================
  // DATABASE - VESTIDOS
  // ==========================================
  async getVestidos() {
    const { data, error } = await this.supabase
      .from('vestidos')
      .select('*')
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data;
  }

  async addVestido(vestido: object) {
    const { error } = await this.supabase.from('vestidos').insert([vestido]);
    if (error) throw error;
  }

  async deleteVestido(id: string) {
    const { error } = await this.supabase.from('vestidos').delete().eq('id', id);
    if (error) throw error;
  }

  // ==========================================
  // DATABASE - RESERVAS
  // ==========================================

  /**
   * Trae todas las reservas con el nombre del vestido relacionado.
   * Hace join a vestidos a través de vestido_id.
   */
  async getReservas() {
    const { data, error } = await this.supabase
      .from('reservas')
      .select(`
        *,
        vestidos ( nombre )
      `)
      .order('creado_en', { ascending: false });

    if (error) throw error;

    // Aplanar el nombre del vestido desde el join
    return (data || []).map((r: any) => ({
      ...r,
      vestido_nombre: r.vestidos?.nombre ?? null,
      vestidos: undefined,
    }));
  }

  /**
   * Inserta una reserva y bloquea el vestido si corresponde.
   * Llama a la RPC `reservar_vestido` que valida disponibilidad atómicamente.
   */
  async submitReserva(data: {
    nombre_cliente: string;
    email: string;
    telefono: string;
    tipo_servicio: 'alquiler' | 'compra';
    vestido_id?: string | null;
    talla?: string | null;
    fecha_evento?: string | null;
    forma_pago?: string | null;
    mensaje?: string | null;
    adelanto?: number | null;
  }): Promise<{ success: boolean }> {
    if (data.vestido_id) {
      // Usar RPC para validar disponibilidad y bloquear atómicamente
      // La función crear_reserva_exclusiva hace el SELECT FOR UPDATE internamente
      const { error } = await this.supabase.rpc('crear_reserva_exclusiva', {
        p_nombre_cliente: data.nombre_cliente,
        p_email:          data.email,
        p_telefono:       data.telefono,
        p_tipo_servicio:  data.tipo_servicio,
        p_vestido_id:     data.vestido_id,
        p_vestido_nombre: null,          // se infiere desde la DB
        p_talla:          data.talla ?? null,
        p_fecha_evento:   data.fecha_evento ?? null,
        p_forma_pago:     data.forma_pago ?? null,
        p_adelanto:       data.adelanto ?? null,
        p_mensaje:        data.mensaje ?? null,
      });
      if (error) throw error;
    } else {
      // Consulta general sin vestido — inserta directo sin bloquear ningún vestido
      const { error } = await this.supabase.from('reservas').insert([{
        nombre_cliente: data.nombre_cliente,
        email:          data.email,
        telefono:       data.telefono,
        tipo_servicio:  data.tipo_servicio,
        talla:          data.talla ?? null,
        fecha_evento:   data.fecha_evento ?? null,
        forma_pago:     data.forma_pago ?? null,
        mensaje:        data.mensaje ?? null,
        adelanto:       data.adelanto ?? null,
        estado:         'pendiente',
      }]);
      if (error) throw error;
    }

    return { success: true };
  }

  /**
   * Actualiza el estado de una reserva usando la RPC cambiar_estado_reserva.
   * El trigger de la DB actualiza vestidos.disponible automáticamente.
   * El historial (con estado_anterior) queda registrado desde el servidor.
   */
  async updateReservaEstado(
    reservaId: string,
    estado: EstadoReserva,
    comentario: string
  ): Promise<void> {
    const { error } = await this.supabase.rpc('cambiar_estado_reserva', {
      p_reserva_id:   reservaId,
      p_nuevo_estado: estado,
      p_comentario:   comentario,
      p_admin_id:     this.currentUser()?.id ?? null,
    });

    if (error) throw error;
  }

  // ==========================================
  // DATABASE - MENSAJES DE CONTACTO
  // ==========================================
  async submitMensaje(data: { nombre: string, email: string, telefono: string, asunto: string, mensaje: string }) {
    const { error } = await this.supabase.from('mensajes_contacto').insert([{
      nombre: data.nombre,
      email: data.email,
      telefono: data.telefono,
      asunto: data.asunto,
      mensaje: data.mensaje,
      estado: 'nuevo'
    }]);
    if (error) throw error;
    return { success: true };
  }

  async getMensajes() {
    const { data, error } = await this.supabase
      .from('mensajes_contacto')
      .select('*')
      .order('creado_en', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async updateMensajeEstado(id: string, estado: string) {
    const { error } = await this.supabase
      .from('mensajes_contacto')
      .update({ estado })
      .eq('id', id);
    if (error) throw error;
  }

  // ==========================================
  // DATABASE - PAGOS DE RESERVA
  // ==========================================
  async submitPago(data: { reserva_id: string, monto: number, metodo_pago: string, referencia?: string }) {
    const { error } = await this.supabase.from('pagos_reserva').insert([{
      reserva_id: data.reserva_id,
      monto: data.monto,
      metodo_pago: data.metodo_pago,
      referencia: data.referencia || null,
      estado: 'pagado',
      fecha_pago: new Date().toISOString()
    }]);
    if (error) throw error;
  }

  async getPagosPorReserva(reservaId: string) {
    const { data, error } = await this.supabase
      .from('pagos_reserva')
      .select('*')
      .eq('reserva_id', reservaId)
      .order('creado_en', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async getPagos() {
    const { data, error } = await this.supabase
      .from('pagos_reserva')
      .select('*')
      .order('creado_en', { ascending: false });
    if (error) throw error;
    return data || [];
  }
}
