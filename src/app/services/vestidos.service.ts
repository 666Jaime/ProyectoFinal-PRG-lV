import { Injectable, signal, computed, inject } from '@angular/core';
import { Vestido, CategoriaVestido, TipoServicio } from '../models/vestido.model';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class VestidosService {
  private supabaseService = inject(SupabaseService);

  readonly MAX_VESTIDOS = 100;

  private _vestidos = signal<Vestido[]>([]);
  readonly vestidos = this._vestidos.asReadonly();

  constructor() {
    this.cargarVestidos();
  }

  async cargarVestidos() {
    try {
      const data = await this.supabaseService.getVestidos();
      if (data) {
        // Transformar rutas relativas de imagen en URLs públicas completas
        const vestidosConUrl = data.map(v => ({
          ...v,
          imagen_url: v.imagen_url ? this.supabaseService.getImageUrl(v.imagen_url) : ''
        }));
        this._vestidos.set(vestidosConUrl as Vestido[]);
      }
    } catch (error) {
      console.error('Error cargando vestidos desde Supabase:', error);
    }
  }

  readonly destacados = computed(() =>
    this._vestidos().filter(v => v.es_destacado && v.disponible).slice(0, 6)
  );

  readonly totalVestidos = computed(() => this._vestidos().length);

  /** Filtra SOLO vestidos disponibles (para secciones como destacados en Home). */
  filtrar(tipo?: TipoServicio | 'todos', categoria?: CategoriaVestido | 'todos'): Vestido[] {
    return this._vestidos().filter(v => {
      const typeMatch = !tipo || tipo === 'todos'
        ? true
        : v.tipo === tipo || v.tipo === 'ambos';
      const catMatch = !categoria || categoria === 'todos'
        ? true
        : v.categoria === categoria;
      return typeMatch && catMatch && v.disponible;
    });
  }

  /**
   * Filtra para el catálogo público: muestra TODOS los vestidos (disponibles y no),
   * para que el cliente vea el estado real de cada uno.
   */
  filtrarCatalogo(tipo?: TipoServicio | 'todos', categoria?: CategoriaVestido | 'todos'): Vestido[] {
    return this._vestidos().filter(v => {
      const typeMatch = !tipo || tipo === 'todos'
        ? true
        : v.tipo === tipo || v.tipo === 'ambos';
      const catMatch = !categoria || categoria === 'todos'
        ? true
        : v.categoria === categoria;
      return typeMatch && catMatch;
    });
  }

  getVestidoById(id: string): Vestido | undefined {
    return this._vestidos().find(v => v.id === id);
  }

  calcularAdelanto(precio: number): number {
    return Math.round(precio * 0.30);
  }

  getGradient(categoria: CategoriaVestido): string {
    const map: Record<CategoriaVestido, string> = {
      noche:       'var(--gradient-noche)',
      novia:       'var(--gradient-novia)',
      coctel:      'var(--gradient-coctel)',
      casual:      'var(--gradient-casual)',
      'quinceañera': 'var(--gradient-quince)',
    };
    return map[categoria] || 'var(--gradient-rose-gold)';
  }
}


