import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SupabaseService } from '../../../services/supabase.service';

@Component({
  selector: 'app-admin-mensajes',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './admin-mensajes.html',
  styleUrl: './admin-mensajes.css'
})
export class AdminMensajesComponent implements OnInit {
  private supabase = inject(SupabaseService);

  mensajes = signal<any[]>([]);
  loading = signal(true);
  updatingId = signal<string | null>(null);

  async ngOnInit() {
    await this.cargarMensajes();
  }

  // Obtiene los mensajes de contacto enviados por los clientes
  async cargarMensajes() {
    this.loading.set(true);
    try {
      const data = await this.supabase.getMensajes();
      this.mensajes.set(data);
    } catch (e) {
      console.error(e);
    } finally {
      this.loading.set(false);
    }
  }

  // Actualiza el estado del mensaje (leído/no leído)
  async cambiarEstado(id: string, nuevoEstado: string) {
    this.updatingId.set(id);
    try {
      await this.supabase.updateMensajeEstado(id, nuevoEstado);
      await this.cargarMensajes();
    } catch (e) {
      console.error(e);
    } finally {
      this.updatingId.set(null);
    }
  }
}

