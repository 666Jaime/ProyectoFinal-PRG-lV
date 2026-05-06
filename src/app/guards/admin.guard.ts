import { inject } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { SupabaseService } from '../services/supabase.service';

export const adminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const supabaseService = inject(SupabaseService);

  let user = supabaseService.currentUser();

  if (!user) {
    user = await supabaseService.getSessionUser();
  }

  if (!user) {
    router.navigate(['/login']);
    return false;
  }

  try {
    const isAdmin = await supabaseService.isActiveAdmin(user.id);

    if (isAdmin) {
      return true;
    }

    router.navigate(['/login']);
    return false;
  } catch (error) {
    console.error('No se pudo validar el acceso administrativo:', error);
    router.navigate(['/login']);
    return false;
  }
};
