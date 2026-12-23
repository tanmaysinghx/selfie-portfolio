import { Component, OnDestroy, computed, signal } from '@angular/core';
import { DB_CAPACITY, StampedeResult, runStampede } from './stampede.model';

interface Run extends StampedeResult { id: number; label: string; }

const PLAY_MS = 4_000;

@Component({
  selector: 'app-stampede-sim',
  standalone: true,
  styleUrl: './sim.scss',
  styles: `
    .plot { position: relative; height: 180px; margin-top: 10px; border-bottom: 1px solid var(--hair-2); }
    .bars { display: flex; align-items: flex-end; gap: 1px; height: 100%; }
    .bars i { flex: 1; min-width: 0; background: var(--muted-2); border-radius: 2px 2px 0 0; }
    .bars i.hot { background: var(--accent); }
    .limit { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--fg); }
    .plot-title { margin-top: 20px; font-size: 13px; line-height: 1.5; color: var(--muted); }
    .axis { display: flex; justify-content: space-between; gap: 8px; margin-top: 6px; font-size: 12px; line-height: 1.4; color: var(--muted); }
    .runs { display: table; width: 100%; margin: 20px 0 0; border-collapse: collapse; font-size: 14px; }
    .runs caption { text-align: left; font-size: 13px; color: var(--muted); padding-bottom: 4px; }
    .runs th, .runs td { min-width: 0; padding: 8px 8px 8px 0; font: 14px/1.4 var(--sans); letter-spacing: 0; text-transform: none; text-align: right; font-variant-numeric: tabular-nums; border-bottom: 1px solid var(--hair); color: var(--fg); background: none; }
    .runs th:first-child { text-align: left; }
    .runs thead th { font-size: 13px; color: var(--muted); }
  `,
  template: `
    <p class="kicker">Try it</p>
    <p class="title">Send a crowd at an expiring cache</p>
    <p class="intro">50,000 requests a second read from a cache with a 60-second TTL. Behind it, the database can answer 1,000 queries a second. Readers give up after one second.</p>

    <div class="controls">
      <fieldset [disabled]="playing()">
        <legend>What expires at 60 seconds</legend>
        <label class="option"><input type="radio" name="stampede-keys" [checked]="keys() === 100" (change)="keys.set(100)" />100 hot keys together</label>
        <label class="option"><input type="radio" name="stampede-keys" [checked]="keys() === 1" (change)="keys.set(1)" />One very hot key</label>
      </fieldset>
      <fieldset [disabled]="playing()">
        <legend>Protections</legend>
        <label class="option"><input type="checkbox" [checked]="jitter()" (change)="jitter.set(!jitter())" />TTL jitter</label>
        <label class="option"><input type="checkbox" [checked]="singleFlight()" (change)="singleFlight.set(!singleFlight())" />Single-flight</label>
        <label class="option"><input type="checkbox" [checked]="stale()" (change)="stale.set(!stale())" />Serve stale while refreshing</label>
      </fieldset>
    </div>
    <button type="button" [attr.aria-disabled]="playing()" (click)="send()">{{ playing() ? 'Running…' : 'Send the crowd' }}</button>

    @if (runs()[0]; as run) {
      <p class="plot-title">Database queries per second. The dashed line is its capacity: 1,000.</p>
      <div class="plot" role="img" [attr.aria-label]="'Database queries per second. Peak ' + format(run.peak) + ', capacity 1,000.'">
        <div class="bars">
          @for (value of run.rate; track $index) {
            <i [class.hot]="value > capacity" [style.height.%]="$index < shown() ? value / top() * 100 : 0"></i>
          }
        </div>
        <div class="limit" [style.bottom.%]="capacity / top() * 100"></div>
      </div>
      <div class="axis"><span>52 s after caching</span><span>60 s</span><span>68 s</span></div>

      <p class="result" aria-live="polite">{{ playing() ? '' : verdict() }}</p>
      @if (!playing()) {
        <table class="runs">
          <caption>Your runs, newest first</caption>
          <thead><tr><th scope="col">Setup</th><th scope="col">Queries</th><th scope="col">Peak per second</th><th scope="col">Failed readers</th></tr></thead>
          <tbody>
            @for (item of runs(); track item.id) {
              <tr><th scope="row">{{ item.label }}</th><td>{{ format(item.queries) }}</td><td [class.bad]="item.peak > capacity">{{ format(item.peak) }}</td><td [class.bad]="item.failed">{{ format(item.failed) }}</td></tr>
            }
          </tbody>
        </table>
      }
    }
    <p class="note">A simplified model: 10 app servers, a database that works through its queue in order, and queries that take 40 ms when it isn't busy. Real databases also slow down under load, which makes things worse. The chart's height rescales for each run.</p>
  `
})
export class StampedeComponent implements OnDestroy {
  readonly capacity = DB_CAPACITY;
  readonly keys = signal(100);
  readonly jitter = signal(false);
  readonly singleFlight = signal(false);
  readonly stale = signal(false);
  readonly runs = signal<Run[]>([]);
  readonly shown = signal(0);
  readonly playing = signal(false);
  /** Always leaves room above the capacity line. */
  readonly top = computed(() => Math.max(DB_CAPACITY * 1.6, (this.runs()[0]?.peak ?? 0) * 1.05));
  readonly verdict = computed(() => {
    const run = this.runs()[0];
    if (!run) return '';
    if (run.failed) return `Stampede. The database was asked for up to ${this.format(run.peak)} queries a second, and ${this.format(run.failed)} readers got an error.`;
    if (run.peak > DB_CAPACITY) return `A close call. The queue briefly outgrew the database, but it caught up before anyone timed out.`;
    return `The database barely noticed: a peak of ${this.format(run.peak)} queries a second, and nobody got an error.`;
  });
  private timer?: ReturnType<typeof setInterval>;
  private nextId = 0;

  send(): void {
    if (this.playing()) return;
    const result = runStampede({ keys: this.keys(), jitter: this.jitter(), singleFlight: this.singleFlight(), stale: this.stale() });
    const protections = [this.jitter() && 'jitter', this.singleFlight() && 'single-flight', this.stale() && 'serve stale'].filter(Boolean);
    const label = `${this.keys() === 1 ? 'One key' : '100 keys'}, ${protections.join(' + ') || 'no protection'}`;
    this.runs.update(runs => [{ ...result, id: this.nextId++, label }, ...runs].slice(0, 5));

    const bins = result.rate.length;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.shown.set(bins); return; }
    this.shown.set(0);
    this.playing.set(true);
    const startedAt = performance.now();
    this.timer = setInterval(() => {
      this.shown.set(Math.min(bins, Math.ceil((performance.now() - startedAt) / PLAY_MS * bins)));
      if (this.shown() === bins) { clearInterval(this.timer); this.playing.set(false); }
    }, 50);
  }

  format(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
