import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { VestidosService } from '../../services/vestidos.service';
import { SupabaseService } from '../../services/supabase.service';

type FormaReserva = 'alquiler' | 'compra';

@Component({
  selector: 'app-contacto',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './contacto.html',
  styleUrl: './contacto.css'
})
export class ContactoComponent implements OnInit {
  private vestidosService = inject(VestidosService);
  private supabaseService = inject(SupabaseService);
  private route = inject(ActivatedRoute);

  modoContacto = signal<'reserva' | 'mensaje'>('reserva');
  tipoServicio = signal<FormaReserva>('alquiler');
  enviando = signal(false);
  enviado = signal(false);
  error = signal('');
  exito = signal('');
  reservaGuiada = signal(false);
  vestidoFaltante = signal(false);

  form = {
    nombre: '',
    email: '',
    telefono: '',
    vestidoId: '',
    vestido: '',
    talla: '',
    fechaEvento: '',
    precioVestido: null as number | null,
    formaPago: '',
    mensaje: '',
  };

  vestidos = this.vestidosService.vestidos;

  ngOnInit() {
    this.route.queryParamMap.subscribe(params => {
      const vestidoId = params.get('vestidoId') ?? '';
      const tipo = params.get('tipo');
      const precioVenta = Number(params.get('precioVenta'));

      if (vestidoId) {
        this.form.vestidoId = vestidoId;
        this.reservaGuiada.set(true);
        this.vestidoFaltante.set(false);
        this.sincronizarVestidoSeleccionado();
      } else {
        // Obligatorio elegir del catálogo según requerimiento del usuario
        this.vestidoFaltante.set(true);
      }

      if (tipo === 'compra' || tipo === 'alquiler') {
        this.setTipo(tipo);
      }

      if (!Number.isNaN(precioVenta) && precioVenta > 0) {
        this.form.precioVestido = precioVenta;
      }
    });
  }

  setTipo(tipo: FormaReserva) {
    this.tipoServicio.set(tipo);
    this.form.formaPago = '';

    if (tipo === 'compra') {
      this.form.precioVestido = this.vestidoSeleccionado?.precio_venta ?? this.form.precioVestido;
    } else {
      this.form.precioVestido = null;
    }
  }

  get vestidoSeleccionado() {
    return this.vestidos().find(vestido => vestido.id === this.form.vestidoId);
  }

  get vestidosSeleccionables() {
    return this.vestidos().filter(vestido => vestido.disponible || vestido.id === this.form.vestidoId);
  }

  get reservaBloqueada(): boolean {
    return Boolean(this.form.vestidoId && this.vestidoSeleccionado && !this.vestidoSeleccionado.disponible);
  }

  get precioVenta(): number | null {
    return this.vestidoSeleccionado?.precio_venta ?? this.form.precioVestido;
  }

  get adelanto(): number {
    const precio = this.precioVenta;
    if (!precio) return 0;
    return this.vestidosService.calcularAdelanto(precio);
  }

  get minFecha(): string {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + 1);
    return fecha.toISOString().split('T')[0];
  }

  get puedeEnviar(): boolean {
    return Boolean(
      this.form.nombre &&
      this.form.email &&
      this.form.telefono &&
      this.form.vestidoId &&
      !this.reservaBloqueada &&
      !this.enviando()
    );
  }

  onVestidoChange(vestidoId: string) {
    this.form.vestidoId = vestidoId;
    this.sincronizarVestidoSeleccionado();
  }

  async onSubmit() {
    this.error.set('');
    this.exito.set('');

    if (this.reservaBloqueada) {
      this.error.set('Este vestido ya fue apartado por otra clienta. Elige otro diseño o contáctanos para ver opciones similares.');
      return;
    }

    if (this.tipoServicio() === 'compra' && !this.form.formaPago) {
      this.error.set('Selecciona la forma de pago del adelanto para continuar.');
      return;
    }

    this.enviando.set(true);

    try {
      if (this.modoContacto() === 'mensaje') {
        // Enviar a la tabla mensajes_contacto
        await this.supabaseService.submitMensaje({
          nombre: this.form.nombre,
          email: this.form.email,
          telefono: this.form.telefono,
          asunto: 'Consulta General',
          mensaje: this.form.mensaje || 'Sin mensaje'
        });
        this.exito.set('Tu consulta fue enviada exitosamente. Te responderemos muy pronto.');
      } else {
        // Enviar a la tabla reservas
        await this.supabaseService.submitReserva({
          nombre_cliente: this.form.nombre,
          email: this.form.email,
          telefono: this.form.telefono,
          tipo_servicio: this.tipoServicio(),
          vestido_id: this.form.vestidoId || null,
          talla: this.form.talla || null,
          fecha_evento: this.form.fechaEvento || null,
          forma_pago: this.tipoServicio() === 'compra' ? this.form.formaPago || null : null,
          mensaje: this.form.mensaje || null,
          adelanto: this.tipoServicio() === 'compra' ? this.adelanto : null,
        });
        await this.vestidosService.cargarVestidos();
        this.exito.set('Tu solicitud fue enviada. El vestido quedó apartado mientras revisamos tu reserva.');
      }

      this.enviado.set(true);
      this.resetForm();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error: any) {
      const mensaje = typeof error?.message === 'string' ? error.message : '';

      if (
        mensaje.includes('duplicate key value') ||
        mensaje.includes('idx_reservas_vestido_activo') ||
        mensaje.includes('ya no está disponible')
      ) {
        this.error.set('Este vestido acaba de ser reservado por otra clienta. Por favor elige otro diseño disponible.');
      } else {
        this.error.set('No pudimos enviar tu solicitud en este momento. Intenta nuevamente o contáctanos por WhatsApp.');
      }
    } finally {
      this.enviando.set(false);
    }
  }

  resetForm() {
    this.form = {
      nombre: '',
      email: '',
      telefono: '',
      vestidoId: '',
      vestido: '',
      talla: '',
      fechaEvento: '',
      precioVestido: null,
      formaPago: '',
      mensaje: '',
    };

    this.reservaGuiada.set(false);
  }

  limpiarVestidoSeleccionado() {
    this.form.vestidoId = '';
    this.form.vestido = '';
    this.form.talla = '';
    this.form.precioVestido = null;
    this.reservaGuiada.set(false);
    this.error.set('');
  }

  private sincronizarVestidoSeleccionado() {
    const vestido = this.vestidoSeleccionado;
    this.form.vestido = vestido?.nombre ?? '';

    if (this.tipoServicio() === 'compra') {
      this.form.precioVestido = vestido?.precio_venta ?? this.form.precioVestido;
    }
  }

  get tallas(): string[] {
    if (this.vestidoSeleccionado && this.vestidoSeleccionado.tallas?.length) {
      const ocupadas = this.vestidoSeleccionado.tallas_ocupadas || [];
      // Solo devolver las tallas que NO estén ocupadas
      return this.vestidoSeleccionado.tallas.filter(t => !ocupadas.includes(t));
    }
    // Si no hay vestido, no mostrar tallas genéricas para evitar confusión
    return [];
  }

  formasPago = ['Efectivo', 'Transferencia bancaria', 'QR o billetera digital'];

  nuevaSolicitud() {
    this.enviado.set(false);
    this.vestidoFaltante.set(true);
    this.limpiarVestidoSeleccionado();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
