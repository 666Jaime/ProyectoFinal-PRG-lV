import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent {
  private supabaseService = inject(SupabaseService);
  private router = inject(Router);

  constructor() {
    if (this.supabaseService.currentUser()) {
      this.router.navigate(['/admin']);
    }
  }

  email = '';
  password = '';

  loading = signal(false);
  errorMsg = signal('');

  async onLogin() {
    if (!this.email || !this.password) {
      this.errorMsg.set('Por favor completa ambos campos.');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set('');

    try {
      await this.supabaseService.signIn(this.email, this.password);
      this.router.navigate(['/admin']);
    } catch (error: any) {
      console.error(error);
      this.errorMsg.set('Correo o contraseña incorrectos.');
    } finally {
      this.loading.set(false);
    }
  }
}
