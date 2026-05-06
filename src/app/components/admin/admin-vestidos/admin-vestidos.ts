import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SlicePipe } from '@angular/common';
import { SupabaseService } from '../../../services/supabase.service';
import { VestidosService } from '../../../services/vestidos.service';
import { CategoriaVestido, TipoServicio, Vestido } from '../../../models/vestido.model';

@Component({
  selector: 'app-admin-vestidos',
  imports: [FormsModule, SlicePipe],
  templateUrl: './admin-vestidos.html',
  styleUrl: './admin-vestidos.css'
})
export class AdminVestidosComponent {
  private supabaseService = inject(SupabaseService);
  public vestidosService = inject(VestidosService);

  showForm = signal(false);
  loading = signal(false);
  errorMsg = signal('');
  successMsg = signal('');

  selectedFile: File | null = null;
  selectedFileName = signal('');

  categorias: { value: CategoriaVestido; label: string }[] = [
    { value: 'noche', label: 'Vestido de noche' },
    { value: 'novia', label: 'Vestido de novia' },
    { value: 'coctel', label: 'Vestido de cóctel' },
    { value: 'quinceañera', label: 'Vestido de quinceañera' },
    { value: 'casual', label: 'Vestido casual' },
  ];

  tipos: { value: TipoServicio; label: string }[] = [
    { value: 'venta', label: 'Solo venta' },
    { value: 'alquiler', label: 'Solo alquiler' },
    { value: 'ambos', label: 'Venta y alquiler' },
  ];

  form: Partial<Vestido> = this.getEmptyForm();

  // Inicializa el formulario con valores por defecto
  getEmptyForm(): Partial<Vestido> {
    return {
      categoria: 'noche',
      tipo: 'venta',
      precio_alquiler: undefined,
      precio_venta: undefined,
      tallas: [],
      es_destacado: false,
      disponible: true,
      color: '',
      material: ''
    };
  }

  TODAS_TALLAS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

  hasTalla(talla: string) {
    return this.form.tallas?.includes(talla);
  }

  saving = this.loading;

  // Agrega o elimina una talla del listado seleccionado
  toggleTalla(talla: string) {
    const current = this.form.tallas || [];
    this.form.tallas = current.includes(talla)
      ? current.filter(item => item !== talla)
      : [...current, talla];
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (file) {
      this.selectedFile = file;
      this.selectedFileName.set(file.name);
    }
  }

  // Procesa el guardado del vestido e imagen en Supabase
  async onSubmit() {
    if (!this.selectedFile) {
      this.errorMsg.set('Debes seleccionar una foto del vestido para publicarlo.');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set('');
    this.successMsg.set('');

    try {
      const folder = this.getStorageFolder(this.form.categoria);
      const imagePath = await this.supabaseService.uploadImage(this.selectedFile, folder);

      const nuevoVestido = {
        ...this.form,
        nombre: this.buildDisplayName(),
        descripcion: this.buildDescription(),
        imagen_url: imagePath
      };

      await this.supabaseService.addVestido(nuevoVestido);
      await this.vestidosService.cargarVestidos();

      this.successMsg.set('Vestido publicado correctamente.');
      this.form = this.getEmptyForm();
      this.selectedFile = null;
      this.selectedFileName.set('');
      this.showForm.set(false);

      setTimeout(() => this.successMsg.set(''), 3000);
    } catch (error) {
      console.error(error);
      this.errorMsg.set('No pudimos guardar el vestido. Revisa la conexion e intentalo nuevamente.');
    } finally {
      this.loading.set(false);
    }
  }

  // Genera un nombre amigable basado en categoría y atributos
  buildDisplayName(): string {
    const categoria = this.getCategoriaLabel(this.form.categoria);
    const color = this.form.color?.trim();
    const material = this.form.material?.trim();
    const detalles = [color, material].filter(Boolean).join(' ');

    return detalles ? `${categoria} ${detalles}` : categoria;
  }

  // Genera una descripción detallada automática
  buildDescription(): string {
    const tipo = this.getTipoLabel(this.form.tipo);
    const color = this.form.color?.trim();
    const material = this.form.material?.trim();
    const tallas = this.form.tallas?.length ? this.form.tallas.join(', ') : 'por confirmar';
    const extras = [color, material].filter(Boolean).join(', ');
    const detalleVisual = extras ? ` Acabado: ${extras}.` : '';

    return `${this.getCategoriaLabel(this.form.categoria)} disponible para ${tipo}. Tallas: ${tallas}.${detalleVisual}`.trim();
  }

  private getCategoriaLabel(categoria?: CategoriaVestido): string {
    return this.categorias.find(item => item.value === categoria)?.label || 'Vestido';
  }

  private getTipoLabel(tipo?: TipoServicio): string {
    const map: Record<TipoServicio, string> = {
      venta: 'venta',
      alquiler: 'alquiler',
      ambos: 'venta y alquiler'
    };

    return tipo ? map[tipo] : 'venta';
  }

  // Retorna la carpeta de almacenamiento según la categoría
  private getStorageFolder(categoria?: CategoriaVestido): string {
    const map: Record<CategoriaVestido, string> = {
      noche: 'noche',
      novia: 'novia',
      coctel: 'coctel',
      casual: 'casual',
      'quinceañera': 'quinceanera',
    };

    return categoria ? map[categoria] : 'general';
  }

  // Elimina un vestido del catálogo tras confirmación
  async deleteVestido(id: string) {
    if (!confirm('Seguro que quieres eliminar este vestido del catalogo?')) {
      return;
    }

    try {
      await this.supabaseService.deleteVestido(id);
      await this.vestidosService.cargarVestidos();
    } catch (error) {
      console.error(error);
      alert('No pudimos eliminar el vestido.');
    }
  }
}

