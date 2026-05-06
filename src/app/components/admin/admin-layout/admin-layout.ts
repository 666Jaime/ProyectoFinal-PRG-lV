import { Component, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { SupabaseService } from '../../../services/supabase.service';

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.css'
})
export class AdminLayoutComponent {
  private supabaseService = inject(SupabaseService);
  private router = inject(Router);

  currentUser = this.supabaseService.currentUser;

  async onLogout() {
    await this.supabaseService.signOut();
    this.router.navigate(['/login']);
  }
}
