import { Component, signal, HostListener, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class NavbarComponent {
  private supabaseService = inject(SupabaseService);
  private router = inject(Router);

  menuOpen = signal(false);
  isScrolled = signal(false);
  isDarkHeader = signal(false);
  currentUser = this.supabaseService.currentUser;

  constructor() {
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.isDarkHeader.set(event.urlAfterRedirects.includes('/contacto'));
      }
    });
  }

  toggleMenu() { this.menuOpen.update(v => !v); }
  closeMenu()  { this.menuOpen.set(false); }

  async onLogout() {
    await this.supabaseService.signOut();
    this.closeMenu();
    this.router.navigate(['/login']);
  }

  @HostListener('window:scroll')
  onScroll() { this.isScrolled.set(window.scrollY > 40); }
}
