import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VestidosService } from '../../services/vestidos.service';
import { Vestido, CategoriaVestido, TipoServicio } from '../../models/vestido.model';

type FilterType = TipoServicio | 'todos';
type FilterCat = CategoriaVestido | 'todos';

@Component({
  selector: 'app-catalogo',
  imports: [RouterLink],
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.css'
})
export class CatalogoComponent {
  private vestidosService = inject(VestidosService);

  filterType = signal<FilterType>('todos');
  filterCat = signal<FilterCat>('todos');
  selectedVestido = signal<Vestido | null>(null);

  maxVestidos = this.vestidosService.MAX_VESTIDOS;
  totalVestidos = this.vestidosService.totalVestidos;

  vestidosFiltrados = computed(() =>
    this.vestidosService.filtrarCatalogo(this.filterType(), this.filterCat())
  );

  setType(tipo: FilterType) {
    this.filterType.set(tipo);
  }

  setCat(categoria: FilterCat) {
    this.filterCat.set(categoria);
  }

  openModal(vestido: Vestido) {
    this.selectedVestido.set(vestido);
    document.body.style.overflow = 'hidden';
  }

  closeModal() {
    this.selectedVestido.set(null);
    document.body.style.overflow = '';
  }

  getGradient(categoria: CategoriaVestido) {
    return this.vestidosService.getGradient(categoria);
  }

  getDisponibilidadTexto(vestido: Vestido) {
    return vestido.disponible ? 'Disponible' : 'No disponible';
  }

  getReservaQueryParams(vestido: Vestido, modo?: 'alquiler' | 'compra') {
    const tipoPreferido = modo ?? (vestido.tipo === 'venta' ? 'compra' : 'alquiler');

    return {
      vestidoId: vestido.id,
      vestido: vestido.nombre,
      tipo: tipoPreferido,
      precioVenta: vestido.precio_venta ?? '',
    };
  }

  categories: { value: FilterCat; label: string }[] = [
    { value: 'todos', label: 'Todas' },
    { value: 'noche', label: 'Noche' },
    { value: 'novia', label: 'Novia' },
    { value: 'coctel', label: 'Cóctel' },
    { value: 'quinceañera', label: 'Quinceañera' },
    { value: 'casual', label: 'Casual' },
  ];

  types: { value: FilterType; label: string }[] = [
    { value: 'todos', label: 'Todos' },
    { value: 'alquiler', label: 'Solo alquiler' },
    { value: 'venta', label: 'Solo venta' },
  ];
}
