import { Component, inject, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SupabaseService } from '../../../services/supabase.service';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, parseISO, startOfMonth, endOfMonth, eachMonthOfInterval, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';

@Component({
  selector: 'app-admin-reportes',
  standalone: true,
  imports: [CommonModule, BaseChartDirective],
  templateUrl: './admin-reportes.html',
  styleUrl: './admin-reportes.css'
})
export class AdminReportesComponent implements OnInit {
  private supabaseService = inject(SupabaseService);

  loading = true;
  stats = {
    totalRevenue: 0,
    totalReservations: 0,
    pendingReservations: 0,
    confirmedReservations: 0
  };

  // Configuración del gráfico de ingresos mensuales
  public lineChartData: ChartData<'line'> = {
    labels: [],
    datasets: [
      {
        data: [],
        label: 'Ingresos (Bs)',
        backgroundColor: 'rgba(168, 129, 175, 0.2)',
        borderColor: '#a881af',
        pointBackgroundColor: '#fff',
        pointBorderColor: '#a881af',
        fill: 'origin',
        tension: 0.4
      }
    ]
  };

  public lineChartOptions: ChartConfiguration['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        titleColor: '#fff',
        bodyColor: '#fff',
        padding: 12,
        cornerRadius: 10
      }
    },
    scales: {
      y: {
        grid: { color: 'rgba(0, 0, 0, 0.05)' },
        ticks: { color: '#666' }
      },
      x: {
        grid: { display: false },
        ticks: { color: '#666' }
      }
    }
  };

  // Configuración del gráfico de distribución por estado
  public pieChartData: ChartData<'pie'> = {
    labels: ['Pendiente', 'Confirmada', 'Completada', 'Cancelada'],
    datasets: [
      {
        data: [0, 0, 0, 0],
        backgroundColor: [
          'rgba(255, 206, 86, 0.7)',
          'rgba(54, 162, 235, 0.7)',
          'rgba(75, 192, 192, 0.7)',
          'rgba(255, 99, 132, 0.7)'
        ],
        borderColor: 'rgba(255, 255, 255, 0.1)',
        borderWidth: 2
      }
    ]
  };

  public pieChartOptions: ChartConfiguration['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom',
        labels: { color: '#444', padding: 20 }
      }
    }
  };

  @ViewChild('salesChart') salesChart?: BaseChartDirective;
  @ViewChild('statusChart') statusChart?: BaseChartDirective;

  async ngOnInit() {
    await this.loadData();
  }

  // Carga principal de datos desde el servicio
  async loadData() {
    this.loading = true;
    try {
      const [reservas, pagos] = await Promise.all([
        this.supabaseService.getReservas(),
        this.supabaseService.getPagos()
      ]);

      this.processStats(reservas, pagos);
      this.processMonthlySales(pagos);
      this.processStatusDistribution(reservas);

    } catch (error) {
      console.error('Error loading reports data:', error);
    } finally {
      this.loading = false;
    }
  }

  // Calcula contadores y montos totales
  processStats(reservas: any[], pagos: any[]) {
    this.stats.totalReservations = reservas.length;
    this.stats.pendingReservations = reservas.filter(r => r.estado === 'pendiente').length;
    this.stats.confirmedReservations = reservas.filter(r => r.estado === 'confirmada').length;
    this.stats.totalRevenue = pagos.reduce((acc, p) => acc + (p.monto || 0), 0);
  }

  // Agrupa pagos por mes para la gráfica de líneas
  processMonthlySales(pagos: any[]) {
    const months = eachMonthOfInterval({
      start: subMonths(new Date(), 5),
      end: new Date()
    });

    const labels = months.map(m => format(m, 'MMM', { locale: es }));
    const data = months.map(m => {
      const start = startOfMonth(m);
      const end = endOfMonth(m);
      return pagos
        .filter(p => {
          const date = parseISO(p.fecha_pago || p.creado_en);
          return date >= start && date <= end;
        })
        .reduce((acc, p) => acc + (p.monto || 0), 0);
    });

    this.lineChartData = {
      labels,
      datasets: [
        {
          ...this.lineChartData.datasets[0],
          data
        }
      ]
    };

    setTimeout(() => {
      this.salesChart?.update();
    }, 100);
  }

  // Distribuye reservas según su estado para la gráfica circular
  processStatusDistribution(reservas: any[]) {
    const counts = [
      reservas.filter(r => r.estado === 'pendiente').length,
      reservas.filter(r => r.estado === 'confirmada').length,
      reservas.filter(r => r.estado === 'completada').length,
      reservas.filter(r => r.estado === 'cancelada').length
    ];

    this.pieChartData = {
      ...this.pieChartData,
      datasets: [
        {
          ...this.pieChartData.datasets[0],
          data: counts
        }
      ]
    };

    setTimeout(() => {
      this.statusChart?.update();
    }, 100);
  }

  // Genera y descarga el informe PDF con estilos premium
  async exportPDF() {
    try {
      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // Captura el canvas del gráfico con fondo blanco para el PDF
      const getChartImage = (chartInstance: any) => {
        if (!chartInstance) return null;

        const initialAnimation = chartInstance.options.animation;
        chartInstance.options.animation = false;
        chartInstance.update('none');

        const canvas = chartInstance.canvas;
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const ctx = tempCanvas.getContext('2d');

        let dataUrl = '';
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          ctx.drawImage(canvas, 0, 0);
          dataUrl = tempCanvas.toDataURL('image/png', 1.0);
        } else {
          dataUrl = canvas.toDataURL('image/png', 1.0);
        }

        chartInstance.options.animation = initialAnimation;
        chartInstance.update('none');

        return dataUrl;
      };

      // Encabezado del documento
      doc.setFillColor(45, 35, 50);
      doc.rect(0, 0, pageWidth, 50, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(26);
      doc.setFont('helvetica', 'bold');
      doc.text('ALICIA STYLES', 15, 25);

      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      doc.text('ADMINISTRATION REPORT', 15, 35);

      doc.setFontSize(10);
      doc.text(`Generado el: ${format(new Date(), 'dd/MM/yyyy HH:mm', { locale: es })}`, pageWidth - 70, 25);
      doc.text('Sistema de Gestión de Vestidos', pageWidth - 70, 32);

      doc.setDrawColor(168, 129, 175);
      doc.setLineWidth(1);
      doc.line(15, 42, 60, 42);

      // Sección 1: Resumen General
      doc.setTextColor(40, 40, 40);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('1. Resumen General de Operaciones', 15, 65);

      autoTable(doc, {
        startY: 75,
        head: [['Indicador de Rendimiento', 'Valor Actualizado']],
        body: [
          ['Ingresos Totales (Ventas y Reservas)', `Bs ${this.stats.totalRevenue.toLocaleString()}`],
          ['Volumen Total de Reservas', `${this.stats.totalReservations} registros`],
          ['Reservas en Estado Pendiente', `${this.stats.pendingReservations} solicitudes`],
          ['Reservas Confirmadas / Pagadas', `${this.stats.confirmedReservations} reservas`]
        ],
        theme: 'grid',
        headStyles: { fillColor: [168, 129, 175], textColor: 255, fontSize: 12, halign: 'center' },
        bodyStyles: { fontSize: 11, cellPadding: 8 },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
      });

      // Sección 2: Análisis Gráfico
      doc.addPage();
      doc.setFillColor(45, 35, 50);
      doc.rect(0, 0, pageWidth, 15, 'F');

      doc.setTextColor(40, 40, 40);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('2. Análisis Visual de Datos', 15, 30);

      const salesImg = getChartImage(this.salesChart?.chart);
      if (salesImg) {
        doc.setFontSize(13);
        doc.text('2.1 Evolución Histórica de Ingresos (Últimos 6 meses)', 15, 45);
        doc.addImage(salesImg, 'PNG', 15, 50, 180, 85);
      }

      const statusImg = getChartImage(this.statusChart?.chart);
      if (statusImg) {
        doc.setFontSize(13);
        doc.text('2.2 Distribución de Reservas por Estado Operativo', 15, 150);
        doc.addImage(statusImg, 'PNG', 45, 160, 120, 100);
      }

      // Sección 3: Detalle de Reservas
      doc.addPage();
      doc.setFillColor(45, 35, 50);
      doc.rect(0, 0, pageWidth, 15, 'F');

      doc.setTextColor(40, 40, 40);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('3. Detalle de Reservas Recientes', 15, 30);

      const reservas = await this.supabaseService.getReservas();
      const tableData = reservas.slice(0, 20).map(r => [
        format(parseISO(r.creado_en), 'dd/MM/yy'),
        r.nombre_cliente,
        r.vestido_nombre || 'Sin especificar',
        r.tipo_servicio,
        r.estado.toUpperCase()
      ]);

      autoTable(doc, {
        startY: 40,
        head: [['Fecha', 'Cliente', 'Producto/Vestido', 'Servicio', 'Estado']],
        body: tableData,
        headStyles: { fillColor: [45, 35, 50], textColor: 255 },
        alternateRowStyles: { fillColor: [245, 245, 250] },
        margin: { top: 40 }
      });

      // Pie de página con numeración
      const pageCount = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(`Alicia Styles Dashboard - Página ${i} de ${pageCount}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      }

      doc.save(`Reporte_AliciaStyles_${format(new Date(), 'yyyy-MM-dd')}.pdf`);

    } catch (error) {
      console.error('Error al exportar PDF:', error);
      alert('Hubo un error al generar el PDF.');
    }
  }
}

