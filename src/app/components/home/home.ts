import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VestidosService } from '../../services/vestidos.service';

import { TitleCasePipe } from '@angular/common';

@Component({
  selector: 'app-home',
  imports: [RouterLink, TitleCasePipe],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class HomeComponent implements OnInit, OnDestroy {
  private vestidosService = inject(VestidosService);

  vestidosDestacados = this.vestidosService.destacados;
  totalVestidos    = this.vestidosService.totalVestidos;
  maxVestidos      = this.vestidosService.MAX_VESTIDOS;

  currentSlide = signal(0);
  private intervalId: any;

  ngOnInit() {
    this.startCarousel();
  }

  private startCarousel() {
    if (this.intervalId) clearInterval(this.intervalId);
    
    this.intervalId = setInterval(() => {
      const items = this.vestidosDestacados();
      const count = items.length;
      
      if (count > 1) {
        const next = (this.currentSlide() + 1) % count;
        this.currentSlide.set(next);
      }
    }, 5000);
  }

  ngOnDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  getGradient(categoria: any) {
    return this.vestidosService.getGradient(categoria);
  }
}
