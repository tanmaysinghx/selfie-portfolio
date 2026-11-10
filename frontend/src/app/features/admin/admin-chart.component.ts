import { Component, ElementRef, effect, input, viewChild } from '@angular/core';
import type { Chart } from 'chart.js';

@Component({
  selector: 'app-admin-chart',
  template: '<div class="plot"><canvas #canvas role="img" [attr.aria-label]="label()"></canvas></div>',
  styles: ['.plot { position: relative; height: 290px; }']
})
export class AdminChartComponent {
  labels = input.required<string[]>();
  values = input.required<number[]>();
  label = input.required<string>();
  type = input<'bar' | 'doughnut'>('bar');
  canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  constructor() {
    effect(onCleanup => {
      const canvas = this.canvas().nativeElement;
      const labels = this.labels(), values = this.values(), type = this.type(), label = this.label();
      let cancelled = false;
      let chart: Chart | undefined;
      onCleanup(() => { cancelled = true; chart?.destroy(); });
      void import('chart.js/auto').then(({ default: Chart }) => {
        if (cancelled) return;
        chart = new Chart(canvas, {
          type,
          data: { labels, datasets: [{ label, data: values, backgroundColor: ['#a44224', '#527c6a', '#d9a65d', '#717da6', '#bd806d', '#8c9873'], borderWidth: 0, borderRadius: type === 'bar' ? 5 : 0 }] },
          options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: type === 'doughnut', position: 'bottom' } },
            ...(type === 'bar' ? { scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } } : {})
          }
        });
      });
    });
  }
}
