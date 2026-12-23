import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { GameDockComponent } from './core/components/game-dock/game-dock.component';
import { HeaderComponent } from './core/components/header/header.component';
import { FooterComponent } from './core/components/footer/footer.component';
import { SearchModalComponent } from './core/components/search-modal/search-modal.component';
import { SeasonalFallComponent } from './core/components/seasonal-fall/seasonal-fall.component';
import { SnowPilesComponent } from './core/components/snow-piles/snow-piles.component';
import { seasonalTheme } from './core/seasonal-theme';
import { PortfolioDataService } from './core/services/portfolio-data.service';
import { AnalyticsService } from './core/services/analytics.service';
import { PageLayoutService } from './core/services/page-layout.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    HeaderComponent,
    FooterComponent,
    SearchModalComponent,
    SeasonalFallComponent,
    SnowPilesComponent,
    GameDockComponent
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  private dataService = inject(PortfolioDataService);
  readonly layout = inject(PageLayoutService);
  readonly theme = seasonalTheme();

  constructor() {
    inject(AnalyticsService).start();
  }
}
