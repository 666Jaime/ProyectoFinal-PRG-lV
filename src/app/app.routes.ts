import { Routes } from '@angular/router';
import { adminGuard } from './guards/admin.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full'
  },
  {
    path: 'home',
    loadComponent: () => import('./components/home/home').then(m => m.HomeComponent),
    title: 'Alicia Styles - Vestidos Elegantes'
  },
  {
    path: 'catalogo',
    loadComponent: () => import('./components/catalogo/catalogo').then(m => m.CatalogoComponent),
    title: 'Catalogo - Alicia Styles'
  },
  {
    path: 'contacto',
    loadComponent: () => import('./components/contacto/contacto').then(m => m.ContactoComponent),
    title: 'Contacto y Reservas - Alicia Styles'
  },
  {
    path: 'ayuda',
    loadComponent: () => import('./components/ayuda/ayuda').then(m => m.AyudaComponent),
    title: 'Ayuda - Alicia Styles'
  },
  {
    path: 'login',
    loadComponent: () => import('./components/login/login').then(m => m.LoginComponent),
    title: 'Acceso Admin - Alicia Styles'
  },
  {
    path: 'admin',
    loadComponent: () => import('./components/admin/admin-layout/admin-layout').then(m => m.AdminLayoutComponent),
    canActivate: [adminGuard],
    children: [
      { path: '', redirectTo: 'vestidos', pathMatch: 'full' },
      {
        path: 'vestidos',
        loadComponent: () => import('./components/admin/admin-vestidos/admin-vestidos').then(m => m.AdminVestidosComponent),
        title: 'Gestion de Vestidos - Admin'
      },
      {
        path: 'reservas',
        loadComponent: () => import('./components/admin/admin-reservas/admin-reservas').then(m => m.AdminReservasComponent),
        title: 'Ver Reservas - Admin'
      },
      {
        path: 'mensajes',
        loadComponent: () => import('./components/admin/admin-mensajes/admin-mensajes').then(m => m.AdminMensajesComponent),
        title: 'Bandeja de Mensajes - Admin'
      },
      {
        path: 'reportes',
        loadComponent: () => import('./components/admin/admin-reportes/admin-reportes').then(m => m.AdminReportesComponent),
        title: 'Reportes y Estadísticas - Admin'
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
