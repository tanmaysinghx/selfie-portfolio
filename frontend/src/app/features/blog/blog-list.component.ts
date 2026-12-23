import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BlogService } from '../../core/services/blog.service';
import { ReadingProgressService } from '../../core/services/reading-progress.service';
import { BlogPostMeta } from '../../core/models/portfolio.model';

const PAGE_SIZE = 8;

@Component({
  selector: 'app-blog-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <main class="w-full">
      <section class="blog-list-heading pt-10 pb-8" aria-labelledby="blog-title">
        <div class="container">
          <p class="font-mono text-[11px] tracking-[0.08em] uppercase text-accent m-0 mb-4">
            Blog · {{ blog.posts().length }} {{ blog.posts().length === 1 ? 'post' : 'posts' }}
          </p>
          <h1 id="blog-title" class="m-0 text-[clamp(38px,4.5vw,56px)] font-medium tracking-[-0.045em] leading-[1.08]">
            Notes from the
            <span class="font-serif italic font-normal tracking-[-0.02em] heading-highlight">workbench.</span>
          </h1>
          <p class="text-muted text-[16px] mt-4 mb-0 max-w-[620px] leading-relaxed">
            Notes on Java, building software, and what I learn along the way.
          </p>

          <!-- Site stats: shown only when the stats API answers; nothing renders otherwise. -->
          <dl *ngIf="siteStats().length" class="site-stats" aria-label="Site stats">
            <div *ngFor="let s of siteStats()" [attr.title]="s.title">
              <dt>{{ s.label }}</dt>
              <dd>{{ s.value }}</dd>
            </div>
          </dl>

          <a *ngIf="continueReading() as item" [routerLink]="['/blog', item.post.slug]" class="continue-card group">
            <span class="continue-ring" [style.--p]="percent(item.state.progress)" aria-hidden="true"></span>
            <span class="min-w-0">
              <span class="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">Continue reading · {{ percent(item.state.progress) }}%</span>
              <span class="block mt-1 font-medium truncate group-hover:text-accent-ink transition-colors">{{ item.post.title }}</span>
              <span *ngIf="item.state.headingText" class="block text-[13px] text-muted truncate">{{ item.state.headingText }}</span>
            </span>
            <span class="ml-auto text-muted" aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <section class="pb-12">
        <div class="container">
          <p *ngIf="blog.isLoaded() && !blog.posts().length" class="text-muted text-[15px]">
            Nothing published yet. The first post is on its way.
          </p>

          <!-- Featured (or latest) post, only on the unfiltered first page -->
          <a
            *ngIf="lead() as post"
            [routerLink]="['/blog', post.slug]"
            class="featured-card group grid grid-cols-1 sm:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] gap-8 lg:gap-10 items-center text-fg no-underline mb-8 pb-8 border-b border-hair">
            <div class="hidden sm:block aspect-[16/10] overflow-hidden bg-bg-2 border border-hair rounded-md">
              <img
                *ngIf="post.cover; else coverFallback"
                [src]="post.cover"
                [alt]="post.coverAlt"
                class="w-full h-full object-contain transition-transform duration-700 group-hover:scale-[1.03]" />
              <ng-template #coverFallback>
                <div class="w-full h-full grid place-items-center font-serif italic text-2xl text-muted p-5 text-center">
                  {{ post.title }}
                </div>
              </ng-template>
            </div>
            <div class="min-w-0">
              <p class="font-mono text-[11px] tracking-[0.08em] uppercase text-accent m-0 mb-3">
                {{ post.featured ? 'Featured post' : 'Latest post' }} · {{ post.date | date: 'mediumDate' }}
              </p>
              <h2 class="font-serif font-normal text-[clamp(28px,3vw,38px)] leading-[1.15] m-0 group-hover:text-accent-ink transition-colors text-pretty">
                {{ post.title }}
              </h2>
              <p class="text-muted text-[15px] leading-[1.7] mt-3 mb-0 max-w-[680px] line-clamp-2">{{ post.description }}</p>
              <div class="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4">
                <span class="inline-link"><span>Read the post</span><span aria-hidden="true">→</span></span>
                <span class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{{ post.readingMinutes }} min read</span>
              </div>
            </div>
          </a>

          <div class="blog-content">
            <div *ngIf="blog.posts().length" #listTop class="list-top min-w-0">
              <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 mb-5">
                <h2 class="m-0 text-[24px] font-medium tracking-[-0.02em]">
                  {{ filtering() ? 'Results' : 'More articles' }}
                </h2>
                <div class="list-controls flex flex-col sm:flex-row gap-3">
                  <div class="search" role="search">
                    <svg aria-hidden="true" viewBox="0 0 20 20" class="search-icon"><circle cx="8.5" cy="8.5" r="5.5" /><path d="M13 13l4.5 4.5" /></svg>
                    <label for="blog-search" class="sr-only">Search posts</label>
                    <input
                      #searchInput
                      id="blog-search"
                      type="search"
                      autocomplete="off"
                      placeholder="Search posts"
                      [value]="query()"
                      (focus)="blog.loadSearch()"
                      (input)="setQuery(searchInput.value)"
                      (keydown.escape)="setQuery(''); searchInput.blur()" />
                    <kbd *ngIf="!query()" aria-hidden="true">/</kbd>
                  </div>
                  <div *ngIf="blog.posts().length > 3 && tags().length" class="topic-filter">
                    <label for="blog-topic" class="sr-only">Filter by topic</label>
                    <select #topicSelect id="blog-topic" (change)="setTag(topicSelect.value || null)">
                      <option value="" [selected]="!activeTag()">All topics</option>
                      <option *ngIf="activeTag() && !tags().includes(activeTag()!)" [value]="activeTag()" [selected]="true">{{ activeTag() }}</option>
                      <option *ngFor="let tag of tags()" [value]="tag" [selected]="activeTag() === tag">{{ tag }}</option>
                    </select>
                  </div>
                </div>
              </div>

              <p class="font-mono text-[11px] uppercase tracking-[0.06em] text-muted m-0 mb-4" aria-live="polite">
                <ng-container *ngIf="filtering(); else pageInfo">
                  {{ matches().length }} {{ matches().length === 1 ? 'post' : 'posts' }}<ng-container *ngIf="query().trim()"> for “{{ query().trim() }}”</ng-container><ng-container *ngIf="activeTag()"> in {{ activeTag() }}</ng-container>
                </ng-container>
                <ng-template #pageInfo>
                  <ng-container *ngIf="pageCount() > 1">Page {{ page() }} of {{ pageCount() }}</ng-container>
                </ng-template>
              </p>

              <div *ngIf="filtering() && !matches().length" class="border-t border-hair py-10">
                <p class="m-0 text-[15px]">No posts match that.</p>
                <button type="button" class="clear-btn inline-link mt-4" (click)="clearFilters()">Clear search and filters</button>
              </div>

              <ol *ngIf="pageItems().length" class="m-0 p-0 list-none border-t border-hair">
                <li *ngFor="let post of pageItems()" class="border-b border-hair">
                  <a
                    [routerLink]="['/blog', post.slug]"
                    [fragment]="hits().get(post.slug)?.id || undefined"
                    class="article-row group grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_128px] gap-6 sm:gap-8 py-6 text-fg no-underline items-center">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-2 font-mono text-[11px] uppercase tracking-[0.04em] text-muted">
                        <time [attr.datetime]="post.date">
                          {{ post.date | date: 'mediumDate' }}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span>{{ post.readingMinutes }} min read</span>
                        <span *ngIf="post.featured" class="text-accent">Featured</span>
                        <ng-container *ngIf="readState(post.slug) as state">
                          <span *ngIf="state.finished; else partlyRead">✓ Read</span>
                          <ng-template #partlyRead>
                            <span>{{ percent(state.progress) }}% read</span>
                          </ng-template>
                        </ng-container>
                      </div>
                      <h3 class="m-0 text-[20px] sm:text-[22px] font-medium tracking-[-0.02em] leading-[1.35] group-hover:text-accent-ink transition-colors text-pretty">
                        {{ post.title }}
                      </h3>
                      <p class="m-0 mt-2 text-muted text-[14px] leading-[1.7] max-w-[760px] line-clamp-2">{{ post.description }}</p>
                      <p *ngIf="hits().get(post.slug) as hit" class="search-hit">
                        <strong *ngIf="hit.heading">{{ hit.heading }}</strong>
                        <span><ng-container *ngFor="let part of hit.snippet"><mark *ngIf="part.hit; else plain">{{ part.text }}</mark><ng-template #plain>{{ part.text }}</ng-template></ng-container></span>
                      </p>
                      <div class="flex flex-wrap items-center gap-3 mt-3 text-[12px] text-muted">
                        <span *ngFor="let tag of post.tags | slice:0:2">{{ tag }}</span>
                        <span *ngIf="post.tags.length > 2" [attr.title]="post.tags.slice(2).join(', ')" [attr.aria-label]="'Also tagged ' + post.tags.slice(2).join(', ')">+{{ post.tags.length - 2 }}</span>
                      </div>
                    </div>
                    <div class="hidden sm:block aspect-[4/3] overflow-hidden bg-bg-2 border border-hair rounded">
                      <img
                        *ngIf="post.cover"
                        [src]="post.cover"
                        [alt]="post.coverAlt"
                        loading="lazy"
                        class="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105" />
                      <span *ngIf="!post.cover" class="w-full h-full grid place-items-center font-serif italic text-3xl text-accent" aria-hidden="true">Aa</span>
                    </div>
                  </a>
                </li>
              </ol>

              <nav *ngIf="pageCount() > 1" class="pager" aria-label="Blog pages">
                <button type="button" class="pager-btn" [disabled]="page() === 1" (click)="goTo(page() - 1)">
                  <span aria-hidden="true">←</span> Newer
                </button>
                <ol class="pager-pages">
                  <li *ngFor="let p of pageLinks()">
                    <span *ngIf="p === null; else pageBtn" class="pager-gap" aria-hidden="true">…</span>
                    <ng-template #pageBtn>
                      <button
                        type="button"
                        class="pager-num"
                        [attr.aria-current]="p === page() ? 'page' : null"
                        [attr.aria-label]="'Page ' + p"
                        (click)="goTo(p!)">{{ p }}</button>
                    </ng-template>
                  </li>
                </ol>
                <button type="button" class="pager-btn" [disabled]="page() === pageCount()" (click)="goTo(page() + 1)">
                  Older <span aria-hidden="true">→</span>
                </button>
              </nav>
            </div>
            <!-- Keep rankings below the list so articles retain their full reading width. -->
            <aside *ngIf="mostRead().length" class="most-read min-w-0 pt-8 border-t border-hair" aria-labelledby="most-read-title">
              <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-accent m-0 mb-2">From the archive</p>
              <h2 id="most-read-title" class="m-0 mb-6 text-[24px] font-medium tracking-[-0.02em]">Most read</h2>
              <ol class="m-0 p-0 list-none grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                <li *ngFor="let item of mostRead(); let i = index">
                  <a [routerLink]="['/blog', item.post.slug]" class="group flex gap-4 py-2 text-fg no-underline">
                    <span class="most-read-rank" aria-hidden="true">{{ i + 1 }}</span>
                    <span class="min-w-0">
                      <span class="block text-[16px] font-medium leading-[1.5] group-hover:text-accent-ink transition-colors text-pretty">{{ item.post.title }}</span>
                      <span class="block mt-3 font-mono text-[10px] uppercase tracking-[0.04em] leading-relaxed text-muted">{{ readerLine(item.stats) }}</span>
                    </span>
                  </a>
                </li>
              </ol>
            </aside>
          </div>
        </div>
      </section>
    </main>
  `,
  styles: `
    .blog-content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 48px; }
    .featured-card:focus-visible, .article-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
    .article-row { transition: background-color 0.15s; }
    .article-row:hover { background-color: var(--accent-wash); }
    .list-controls { width: 100%; max-width: 540px; }
    .topic-filter { flex: 0 1 210px; min-width: 0; }
    .topic-filter select {
      width: 100%;
      min-height: 44px;
      padding: 10px 12px;
      font: 400 14px/1.4 var(--sans);
      border: 1px solid var(--hair-2);
      border-radius: 4px;
      background: transparent;
      color: var(--fg);
      cursor: pointer;
    }

    .list-top { scroll-margin-top: 96px; }

    .site-stats {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 28px;
      margin: 22px 0 0;
    }
    .site-stats > div { display: flex; flex-direction: row-reverse; align-items: baseline; gap: 8px; }
    .site-stats dt { font: 500 10px/1.2 var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
    .site-stats dd { margin: 0; font-size: 18px; font-weight: 500; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }

    .most-read-rank {
      flex: none;
      font-family: var(--serif, Georgia, serif);
      font-style: italic;
      font-size: 28px;
      line-height: 1;
      color: var(--accent);
      min-width: 1ch;
    }
    .most-read a:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

    .continue-card {
      display: flex;
      align-items: center;
      gap: 14px;
      max-width: 520px;
      margin-top: 24px;
      padding: 14px 18px;
      border: 1px solid var(--hair-2);
      border-radius: 4px;
      color: var(--fg);
      text-decoration: none;
      transition: border-color 0.15s;
    }
    .continue-card:hover { border-color: var(--fg); }
    .continue-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    /* Progress ring: --p is the percent read. */
    .continue-ring {
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: conic-gradient(var(--accent) calc(var(--p) * 1%), var(--hair) 0);
      mask: radial-gradient(circle, transparent 10px, #000 11px);
    }

    .search-hit { margin: 12px 0 0; padding-left: 14px; border-left: 2px solid var(--accent); font-size: 13px; line-height: 1.65; color: var(--muted); }
    .search-hit strong { display: block; font-weight: 500; color: var(--fg); }
    mark { background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--fg); }
    .search { position: relative; flex: 1; width: 100%; min-width: 0; }
    .search input {
      width: 100%;
      font-family: inherit;
      font-size: 14px;
      line-height: 1.4;
      min-height: 44px;
      padding: 10px 36px 10px 36px;
      border: 1px solid var(--hair-2);
      background: transparent;
      color: var(--fg);
      border-radius: 4px;
      transition: border-color 0.15s;
    }
    .search input::placeholder { color: var(--muted); }
    .search input:focus { outline: none; border-color: var(--fg); }
    .search input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .search-icon {
      position: absolute; left: 12px; top: 50%; width: 16px; height: 16px; transform: translateY(-50%);
      fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; pointer-events: none;
    }
    .search kbd {
      position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
      font: 500 11px/1 var(--mono); color: var(--muted);
      border: 1px solid var(--hair-2); padding: 3px 6px; pointer-events: none;
    }

    .clear-btn { background: transparent; border-width: 0 0 1px; }

    .pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 32px; }
    .pager-pages { display: flex; gap: 4px; list-style: none; margin: 0; padding: 0; }
    .pager-btn, .pager-num {
      font: 500 12px/1 var(--mono);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      border: 1px solid var(--hair-2);
      background: transparent;
      color: var(--fg);
      cursor: pointer;
      min-height: 40px;
      transition: background-color 0.15s, color 0.15s, border-color 0.15s;
    }
    .pager-btn { padding: 0 14px; display: inline-flex; align-items: center; gap: 6px; }
    .pager-num { min-width: 40px; }
    .pager-btn:hover:not(:disabled), .pager-num:hover { border-color: var(--fg); }
    .pager-btn:disabled { color: var(--muted); opacity: 0.5; cursor: default; }
    .pager-num[aria-current='page'] { background: var(--fg); border-color: var(--fg); color: var(--bg); }
    .pager-gap { display: inline-grid; place-items: center; min-width: 24px; min-height: 40px; color: var(--muted); }
    @media (max-width: 639px) {
      .topic-filter { flex-basis: auto; }
      .search input, .topic-filter select { font-size: 16px; }
    }
    @media (max-width: 520px) { .pager-pages { display: none; } }
  `
})
export class BlogListComponent {
  readonly blog = inject(BlogService);
  private reading = inject(ReadingProgressService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private listTop = viewChild<ElementRef<HTMLElement>>('listTop');
  private searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly activeTag = signal<string | null>(null);
  readonly query = signal('');
  private readonly requestedPage = signal(1);

  constructor() {
    // Tag, search and page live in the URL (?tag=java&q=cookies&page=2) so any view can be linked to.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.activeTag.set(params.get('tag'));
      this.query.set(params.get('q') ?? '');
      if (this.query().trim()) void this.blog.loadSearch();
      this.requestedPage.set(Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1));
    });
    // Optional: stats and "Most read" appear only if the API answers. The list never waits for it.
    void this.blog.loadInsights();
  }

  /** Site-wide totals for the strip under the heading; empty when stats are unavailable. */
  readonly siteStats = computed(() => {
    const site = this.blog.insights()?.site;
    if (!site || site.pageViews === 0) return [];
    return [
      { value: compact(site.pageViews), label: site.pageViews === 1 ? 'site view' : 'site views', title: `${site.pageViews.toLocaleString()} page views` },
      { value: compact(site.visitors), label: site.visitors === 1 ? 'visitor' : 'visitors', title: `${site.visitors.toLocaleString()} unique visitors` },
      { value: compact(site.likes), label: site.likes === 1 ? 'like' : 'likes', title: `${site.likes.toLocaleString()} likes across all posts` },
      { value: duration(site.readingSeconds), label: 'spent reading', title: `Average visit: ${duration(site.avgVisitSeconds)}` }
    ].filter(s => s.value !== '0' && s.value !== '0 min');
  });

  /**
   * Up to three published posts with the most readers (then reading time, then views). The
   * featured card is left out here so it isn't repeated in the recommendations.
   */
  readonly mostRead = computed(() => {
    const insights = this.blog.insights();
    const lead = this.lead()?.slug;
    if (!insights || this.filtering() || this.page() !== 1) return [];
    const bySlug = new Map(this.blog.posts().map(p => [p.slug, p]));
    return insights.posts
      .filter(i => i.slug !== lead && bySlug.has(i.slug) && (i.readers > 0 || i.views > 0))
      .slice(0, 3)
      .map(i => ({ post: bySlug.get(i.slug)!, stats: i }));
  });

  readerLine(stats: { readers: number; views: number; avgReadSeconds: number }): string {
    const parts: string[] = [];
    if (stats.readers) parts.push(`${compact(stats.readers)} ${stats.readers === 1 ? 'reader' : 'readers'}`);
    if (stats.avgReadSeconds >= 60) parts.push(`avg ${duration(stats.avgReadSeconds)} read`);
    if (stats.views) parts.push(`${compact(stats.views)} ${stats.views === 1 ? 'view' : 'views'}`);
    return parts.join(' · ');
  }

  /** "/" focuses search, like most docs sites. Ignored while typing in a field. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    this.searchInput()?.nativeElement.focus();
  }

  setTag(tag: string | null): void {
    this.updateUrl({ tag, page: null });
  }

  setQuery(value: string): void {
    this.query.set(value);
    this.updateUrl({ q: value.trim() ? value : null, page: null });
  }

  clearFilters(): void {
    this.query.set('');
    this.updateUrl({ q: null, tag: null, page: null });
  }

  goTo(page: number): void {
    this.updateUrl({ page: page > 1 ? page : null });
    this.listTop()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private updateUrl(queryParams: Params): void {
    this.router.navigate([], { queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  readonly tags = computed(() => [...new Set(this.blog.posts().flatMap(p => p.tags))].sort());

  /** The post most recently left part-way through, if any. */
  readonly continueReading = computed(() => {
    const states = this.reading.states();
    return this.blog.posts()
      .map(post => ({ post, state: states[post.slug] }))
      .filter(item => item.state && item.state.progress >= 0.05 && item.state.progress < 0.95)
      .sort((a, b) => b.state.updatedAt - a.state.updatedAt)[0];
  });

  /** Finished, or at least 5% read: anything less is just a peek. */
  readState(slug: string) {
    const state = this.reading.states()[slug];
    return state && (state.finished || state.progress >= 0.05) ? state : undefined;
  }

  percent(value: number): number {
    return Math.round(value * 100);
  }

  /** Newest first. The index is already sorted, but the list shouldn't depend on that. */
  private readonly newest = computed(() => [...this.blog.posts()].sort((a, b) => b.date.localeCompare(a.date)));

  readonly filtering = computed(() => !!this.query().trim() || !!this.activeTag());

  private readonly results = computed(() => this.blog.search(this.query()));
  /** Where the words were found, for posts that matched inside the article. */
  readonly hits = computed(() => new Map(this.results().map(({ post, hit }) => [post.slug, hit])));

  readonly matches = computed(() => {
    const tag = this.activeTag();
    const posts = this.query().trim() ? this.results().map(({ post }) => post) : this.newest();
    return tag ? posts.filter(p => p.tags.includes(tag)) : posts;
  });

  /** Featured posts pinned on top (newest first), then everything else newest first. */
  private readonly pinned = computed(() => [
    ...this.newest().filter(p => p.featured),
    ...this.newest().filter(p => !p.featured)
  ]);

  /** The top pinned post gets the featured card, but only on the plain first page. */
  readonly lead = computed<BlogPostMeta | undefined>(() =>
    !this.filtering() && this.page() === 1 ? this.pinned()[0] : undefined
  );

  // Unfiltered pages leave out the lead post, since it already has the featured card.
  // Search and tag results are plain newest-first.
  private readonly listed = computed(() =>
    this.filtering() ? this.matches() : this.pinned().slice(1)
  );

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.listed().length / PAGE_SIZE)));
  readonly page = computed(() => Math.min(this.requestedPage(), this.pageCount()));
  readonly pageItems = computed(() => this.listed().slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE));

  /** 1 … 4 5 6 … 12: first, last, and the current page's neighbours. */
  readonly pageLinks = computed<(number | null)[]>(() => {
    const total = this.pageCount();
    const current = this.page();
    const links: (number | null)[] = [];
    for (let p = 1; p <= total; p++) {
      if (p === 1 || p === total || Math.abs(p - current) <= 1) links.push(p);
      else if (links[links.length - 1] !== null) links.push(null);
    }
    return links;
  });
}

/** 1234 -> "1.2K", 1500000 -> "1.5M". */
function compact(n: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** Seconds -> "45 min", "3.5 h", "1,204 h". */
function duration(seconds: number): string {
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const hours = seconds / 3600;
  return `${hours < 10 ? hours.toFixed(1).replace(/\.0$/, '') : Math.round(hours).toLocaleString()} h`;
}
