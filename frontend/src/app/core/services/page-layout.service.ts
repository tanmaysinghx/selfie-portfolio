import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class PageLayoutService {
  readonly immersive = signal(false);
}
