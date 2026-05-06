import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { SupabaseService } from '../../../services/supabase.service';
import { EstadoReserva, Reserva } from '../../../models/vestido.model';
import { VestidosService } from '../../../services/vestidos.service';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-admin-reservas',
  imports: [DatePipe, DecimalPipe, FormsModule],
  templateUrl: './admin-reservas.html',
  styleUrl: './admin-reservas.css'
})
export class AdminReservasComponent implements OnInit {
  private supabaseService = inject(SupabaseService);
  private vestidosService = inject(VestidosService);

  reservas = signal<Reserva[]>([]);
  loading = signal(true);
  updatingId = signal<string | null>(null);
  feedback = signal('');
  error = signal('');
  showForm = signal(false);
  saving = signal(false);

  form = {
    nombre: '',
    email: '',
    telefono: '',
    vestidoId: '',
    talla: '',
    fechaEvento: '',
    tipo: 'alquiler' as 'alquiler' | 'compra',
    mensaje: ''
  };

  vestidosDisponibles = signal<any[]>([]);

  async ngOnInit() {
    await this.cargarReservas();
    await this.cargarVestidos();
  }

  // Carga listado de vestidos para el formulario de registro manual
  async cargarVestidos() {
    try {
      await this.vestidosService.cargarVestidos();
      this.vestidosDisponibles.set(this.vestidosService.vestidos());
    } catch (e) {
      console.error(e);
    }
  }

  // Registra una reserva de forma manual desde el panel
  async onManualSubmit() {
    if (!this.form.nombre || !this.form.vestidoId) {
      this.error.set('Nombre y Vestido son obligatorios.');
      return;
    }

    this.saving.set(true);
    try {
      await this.supabaseService.submitReserva({
        nombre_cliente: this.form.nombre,
        email: this.form.email,
        telefono: this.form.telefono,
        tipo_servicio: this.form.tipo,
        vestido_id: this.form.vestidoId,
        talla: this.form.talla,
        fecha_evento: this.form.fechaEvento || null,
        mensaje: 'Registro manual por admin: ' + (this.form.mensaje || ''),
      });
      this.feedback.set('Reserva manual registrada con éxito.');
      this.showForm.set(false);
      this.resetManualForm();
      await this.cargarReservas();
      await this.vestidosService.cargarVestidos();
    } catch (e) {
      console.error(e);
      this.error.set('Error al registrar la reserva manual.');
    } finally {
      this.saving.set(false);
    }
  }

  resetManualForm() {
    this.form = {
      nombre: '', email: '', telefono: '', vestidoId: '',
      talla: '', fechaEvento: '', tipo: 'alquiler', mensaje: ''
    };
  }

  // Obtiene todas las reservas registradas en el sistema
  async cargarReservas() {
    this.loading.set(true);
    this.error.set('');

    try {
      const data = await this.supabaseService.getReservas();
      this.reservas.set(data || []);
    } catch (error) {
      console.error(error);
      this.error.set('No pudimos cargar las reservas en este momento.');
    } finally {
      this.loading.set(false);
    }
  }

  // Cambia el estado de una reserva y actualiza la disponibilidad
  async actualizarEstado(reserva: Reserva, estado: EstadoReserva) {
    this.updatingId.set(reserva.id);
    this.feedback.set('');
    this.error.set('');

    try {
      const comentario =
        estado === 'cancelada'
          ? 'Reserva cancelada desde el panel administrativo.'
          : estado === 'confirmada'
            ? 'Reserva confirmada desde el panel administrativo.'
            : 'Reserva marcada como entregada.';

      await this.supabaseService.updateReservaEstado(reserva.id, estado, comentario);
      await this.cargarReservas();
      await this.vestidosService.cargarVestidos();
      this.feedback.set(
        estado === 'cancelada'
          ? 'Reserva cancelada y disponibilidad actualizada.'
          : estado === 'entregada'
            ? 'Reserva marcada como entregada.'
            : 'Estado de la reserva actualizado correctamente.'
      );
    } catch (error) {
      console.error(error);
      this.error.set('No se pudo actualizar la reserva. Intenta nuevamente.');
    } finally {
      this.updatingId.set(null);
    }
  }

  getEstadoLabel(estado: EstadoReserva) {
    const map: Record<EstadoReserva, string> = {
      pendiente: 'Pendiente',
      confirmada: 'Confirmada',
      cancelada: 'Cancelada',
      entregada: 'Entregada',
    };
    return map[estado];
  }

  showPagoModal = signal(false);
  pagoReservaId = signal<string | null>(null);
  pagoReservaClient = signal<string>('');
  pagosHistorial = signal<any[]>([]);
  loadingPagos = signal(false);
  pagoForm = {
    monto: null as number | null,
    metodo: 'transferencia',
    referencia: ''
  };

  // Abre el modal para registrar pagos asociados a una reserva
  async abrirModalPago(reserva: Reserva) {
    this.pagoReservaId.set(reserva.id);
    this.pagoReservaClient.set(reserva.nombre_cliente);
    this.showPagoModal.set(true);
    this.pagoForm = { monto: null, metodo: 'transferencia', referencia: '' };

    this.loadingPagos.set(true);
    try {
      const pagos = await this.supabaseService.getPagosPorReserva(reserva.id);
      this.pagosHistorial.set(pagos);
    } catch (e) {
      console.error(e);
    } finally {
      this.loadingPagos.set(false);
    }
  }

  cerrarModalPago() {
    this.showPagoModal.set(false);
    this.pagoReservaId.set(null);
  }

  // Registra un nuevo abono o pago completo para la reserva
  async registrarPago() {
    if (!this.pagoForm.monto || this.pagoForm.monto <= 0) return;
    const rId = this.pagoReservaId();
    if (!rId) return;

    this.updatingId.set('pago_' + rId);
    try {
      await this.supabaseService.submitPago({
        reserva_id: rId,
        monto: this.pagoForm.monto,
        metodo_pago: this.pagoForm.metodo,
        referencia: this.pagoForm.referencia
      });
      const pagos = await this.supabaseService.getPagosPorReserva(rId);
      this.pagosHistorial.set(pagos);
      this.pagoForm = { monto: null, metodo: 'transferencia', referencia: '' };
      this.feedback.set('Pago registrado exitosamente.');
    } catch (e) {
      console.error(e);
      this.error.set('No se pudo registrar el pago.');
    } finally {
      this.updatingId.set(null);
    }
  }
}

