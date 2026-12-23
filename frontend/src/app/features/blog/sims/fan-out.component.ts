import { Component, computed, signal } from '@angular/core';
import { MAX_MACHINES, REQUESTS, chanceOfPause, isSlow, percentileMs, rollDice } from './fan-out.model';

@Component({
  selector: 'app-fan-out-sim',
  standalone: true,
  styleUrl: './sim.scss',
  styles: `
    .grids { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
    .grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; max-width: 280px; margin-top: 8px; }
    .grid i { aspect-ratio: 1; border-radius: 2px; background: var(--hair-2); }
    .grid i.off { background: transparent; box-shadow: inset 0 0 0 1px var(--hair); }
    .grid i.hot { background: var(--accent); }
    .grid i.now { outline: 2px solid var(--fg); outline-offset: 1px; }
    .label { font-size: 13px; line-height: 1.45; color: var(--muted); }
    @media (max-width: 480px) { .grids { gap: 16px; } .grid { gap: 2px; } .label { min-height: 2.9em; } }
  `,
  template: `
    <p class="kicker">Try it</p>
    <p class="title">Add machines until slow becomes normal</p>
    <p class="intro">Every request has to wait for all of the machines. A healthy one answers in 1 ms, a paused one in 100 ms.</p>

    <div class="controls">
      <label class="slider">Machines each request waits for: <b>{{ machines() }}</b>
        <input type="range" min="1" [max]="max" [value]="machines()" (input)="machines.set(+slider.value)" #slider />
      </label>
      <fieldset>
        <legend>Each machine is paused</legend>
        @for (option of chances; track option) {
          <label class="option"><input type="radio" name="fan-out-chance" [checked]="chance() === option" (change)="chance.set(option)" />{{ percent(option) }} of the time</label>
        }
      </fieldset>
    </div>

    <div class="grids">
      <div>
        <p class="label">Request {{ current() + 1 }} waits for {{ machines() }} {{ machines() === 1 ? 'machine' : 'machines' }}; {{ pausedCount() }} paused</p>
        <div class="grid" aria-hidden="true">
          @for (state of machineCells(); track $index) { <i [class]="state"></i> }
        </div>
      </div>
      <div>
        <p class="label">100 requests; <span class="bad">{{ slowCount() }} slow</span></p>
        <div class="grid" aria-hidden="true">
          @for (slow of slowRequests(); track $index) { <i [class.hot]="slow" [class.now]="$index === current()"></i> }
        </div>
      </div>
    </div>

    <dl class="stats">
      <div><dt>Expected to meet a pause</dt><dd>{{ percent(expected()) }}</dd></div>
      <div><dt>Median request (p50)</dt><dd [class.bad]="p50() > 1">{{ p50() }} ms</dd></div>
      <div><dt>Slowest 1% (p99)</dt><dd [class.bad]="p99() > 1">{{ p99() }} ms</dd></div>
    </dl>
    <p class="result" aria-live="polite">{{ verdict() }}</p>
    <div class="actions" style="margin-top: 14px">
      <button type="button" class="quiet" (click)="current.set((current() + 1) % 100)">Look at the next request</button>
      <button type="button" class="quiet" (click)="rolls.set(roll())">Send 100 new requests</button>
    </div>
    <p class="note">The pauses are random, so the slow count moves around the expected share. The percentages and percentiles are calculated.</p>
  `
})
export class FanOutComponent {
  readonly max = MAX_MACHINES;
  readonly chances = [0.001, 0.01, 0.05];
  readonly roll = () => rollDice();
  readonly machines = signal(1);
  readonly chance = signal(0.01);
  readonly current = signal(0);
  readonly rolls = signal(rollDice());

  readonly machineCells = computed(() =>
    this.rolls()[this.current()].map((roll, i) => i >= this.machines() ? 'off' : roll < this.chance() ? 'hot' : ''));
  readonly pausedCount = computed(() => this.machineCells().filter(state => state === 'hot').length);
  readonly slowRequests = computed(() => this.rolls().map(rolls => isSlow(rolls, this.machines(), this.chance())));
  readonly slowCount = computed(() => this.slowRequests().filter(Boolean).length);
  readonly expected = computed(() => chanceOfPause(this.machines(), this.chance()));
  readonly p50 = computed(() => percentileMs(50, this.expected()));
  readonly p99 = computed(() => percentileMs(99, this.expected()));
  readonly verdict = computed(() => {
    if (this.p50() > 1) return 'Most requests now meet a pause. The rare case has become the normal case.';
    if (this.p99() > 1) return 'The typical request is still fast, but more than 1 in 100 now takes 100 ms.';
    return 'Pauses are rare enough that even the p99 looks healthy. Keep adding machines.';
  });

  percent(share: number): string {
    return `${+(share * 100).toFixed(1)}%`;
  }
}
