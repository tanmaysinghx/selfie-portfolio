import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { BlogService } from '../../core/services/blog.service';
import { ReadingProgressService, ReadingState } from '../../core/services/reading-progress.service';
import { BlogStats, ShareChannel } from '../../core/models/portfolio.model';
import { TocEntry, renderMarkdown } from './markdown';
import { highlightCode, renderCharts, renderDiagrams } from './enhance';
import { BlogCommentsComponent } from './blog-comments.component';

const VIEWED_KEY = 'blog:viewed';
const HEADER_OFFSET = 88;

@Component({
  selector: 'app-blog-post',
  standalone: true,
  imports: [CommonModule, RouterLink, BlogCommentsComponent],
  template: `
    <div class="fixed top-0 left-0 right-0 h-[3px] z-50 pointer-events-none" aria-hidden="true">
      <div class="h-full bg-accent origin-left" [style.transform]="'scaleX(' + progress() + ')'"></div>
    </div>

    <main class="w-full">
      <!-- Not found -->
      <section *ngIf="notFound()" class="container article-shell missing-post" aria-labelledby="missing-post-title">
        <div class="missing-intro">
          <div>
            <p class="post-eyebrow">404 · A little off the beaten path</p>
            <h1 id="missing-post-title" class="post-title">That post isn't here.</h1>
            <p class="post-description">The link may be out of date, or there may be a typo in the address. There’s still plenty to explore on the workbench.</p>
            <div class="flex flex-wrap items-center gap-6 mt-7">
              <a routerLink="/blog" class="primary-cta"><span aria-hidden="true">←</span> Browse the blog</a>
              <a routerLink="/" class="inline-link">Back home <span aria-hidden="true">↗</span></a>
            </div>
          </div>
          <span class="missing-number" aria-hidden="true">404</span>
        </div>
        <div *ngIf="suggested().length" class="missing-suggestions">
          <h2 class="post-section-title">A few recent reads</h2>
          <div class="related-posts">
            <a *ngFor="let post of suggested()" [routerLink]="['/blog', post.slug]" class="related-card">
              <div class="related-cover" *ngIf="post.cover">
                <img [src]="post.cover" [alt]="post.coverAlt" loading="lazy" />
              </div>
              <span class="related-meta">{{ post.date | date: 'mediumDate' }} · {{ post.readingMinutes }} min read</span>
              <span class="related-title">{{ post.title }}</span>
              <span class="related-action">Read article <span aria-hidden="true">↗</span></span>
            </a>
          </div>
        </div>
      </section>

      <article *ngIf="!notFound()" class="pb-20">
        <!-- Post header -->
        <header *ngIf="meta() as post" class="container article-shell post-header">
          <div class="post-heading">
            <a routerLink="/blog" class="post-back-link"><span aria-hidden="true">←</span><span>Back to the blog</span></a>
            <h1 class="post-title">
              {{ post.title }}
            </h1>
            <p *ngIf="post.description" class="post-description">
              {{ post.description }}
            </p>
            <div class="post-byline">
              <a routerLink="/" class="post-author">
                <span class="post-author-mark" aria-hidden="true">ts.</span>
                <span><span class="post-author-label">Written by</span><span class="block">Tanmay Singh</span></span>
              </a>
              <div class="post-metadata">
                <time [attr.datetime]="post.date">{{ post.date | date: 'longDate' }}</time>
                <span>{{ post.readingMinutes }} min read</span>
                <span *ngIf="post.updated">Updated {{ post.updated | date: 'mediumDate' }}</span>
              </div>
            </div>
            <div *ngIf="post.tags.length" class="post-tags" aria-label="Topics">
              <a *ngFor="let tag of post.tags" routerLink="/blog" [queryParams]="{ tag }" class="post-tag">{{ tag }}</a>
            </div>
          </div>
        </header>

        <div *ngIf="sectionToc().length > 1" class="container article-shell mb-10 xl:hidden">
          <details class="post-mobile-contents">
            <summary>In this article <span>{{ sectionToc().length }} sections</span></summary>
            <nav aria-label="Article contents" class="pt-3 max-h-[60dvh] overflow-y-auto">
              <a *ngFor="let entry of sectionToc()"
                [href]="'#' + entry.id"
                (click)="scrollToHeading($event, entry.id)"
                [attr.aria-current]="activeId() === entry.id ? 'location' : null"
                class="block py-2.5 text-sm text-muted hover:text-accent no-underline">{{ entry.text }}</a>
            </nav>
          </details>
        </div>

        <!-- Body + table of contents -->
        <div class="container article-shell article-layout" [class.has-contents]="sectionToc().length > 1">
          <div class="article-main">
            <div *ngIf="loading()" class="post-loading" role="status">
              <span class="blog-loading">Opening the article…</span>
              <div class="post-loading-lines" aria-hidden="true"><span></span><span></span><span></span></div>
            </div>
            <div #content class="blog-prose" (click)="onContentClick($event)"></div>

            <p *ngIf="reactionMessage()" role="status" class="text-xs text-muted mt-8 max-w-[720px]">
              {{ reactionMessage() }}
              <button type="button" class="inline-link bg-transparent border-x-0 border-t-0 ml-2" [disabled]="retryingStats()" (click)="retryStats()">{{ retryingStats() ? 'Checking…' : 'Retry' }}</button>
            </p>
            <!-- Reactions & share -->
            <div *ngIf="!loading()" class="post-actions">
              <button
                type="button"
                (click)="like()"
                [disabled]="liked() || liking()"
                class="like-button"
                [attr.aria-pressed]="liked()">
                <span class="text-lg leading-none" aria-hidden="true">{{ liked() ? '♥' : '♡' }}</span>
                <span>{{ liking() ? 'Saving…' : liked() ? 'Thanks!' : 'Enjoyed this?' }}</span>
                <span *ngIf="stats()?.configured" class="font-mono text-[11px] text-muted">{{ stats()?.likes | number }}</span>
              </button>

              <div class="post-share flex flex-wrap items-center gap-4 text-[13px]">
                <span class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Share</span>
                <button *ngIf="canNativeShare" type="button" (click)="nativeShare()" class="inline-link bg-transparent border-x-0 border-t-0">Share…</button>
                <button type="button" (click)="copyLink()" class="inline-link bg-transparent border-x-0 border-t-0">
                  {{ copied() ? 'Copied ✓' : 'Copy link' }}
                </button>
                <a [href]="shareLinkedIn()" target="_blank" rel="noopener noreferrer" class="inline-link" (click)="countShare('linkedin')">LinkedIn</a>
                <a [href]="shareX()" target="_blank" rel="noopener noreferrer" class="inline-link" (click)="countShare('x')">X</a>
              </div>
            </div>

            <!-- Engagement counts: a dash means the count isn't available (yet), never zero. -->
            <dl *ngIf="!loading()" class="post-engagement" aria-label="Post engagement">
              <div><dt>Views</dt><dd [attr.title]="countTitle(stats()?.views)">{{ formatCount(stats()?.views) }}</dd></div>
              <div><dt>Likes</dt><dd [attr.title]="countTitle(stats()?.likes)">{{ formatCount(stats()?.likes) }}</dd></div>
              <div><dt>Shares</dt><dd [attr.title]="countTitle(stats()?.shares)">{{ formatCount(stats()?.shares) }}</dd></div>
              <div><dt>Comments</dt><dd [attr.title]="countTitle(commentCount())">
                <a href="#comments-heading" (click)="scrollToHeading($event, 'comments-heading')">{{ formatCount(commentCount()) }}</a>
              </dd></div>
            </dl>

            <app-blog-comments *ngIf="!loading()" [slug]="slug()" (countChange)="loadedComments.set($event)" />
          </div>

          <aside *ngIf="sectionToc().length > 1" class="post-contents hidden xl:block" aria-label="In this article">
            <nav class="sticky top-24 max-h-[calc(100dvh-120px)] overflow-y-auto pr-3">
              <p class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted m-0 mb-5">In this article</p>
              <ol class="m-0 p-0 list-none border-l border-hair">
                <li *ngFor="let entry of sectionToc()">
                  <a
                    [href]="'#' + entry.id"
                    (click)="scrollToHeading($event, entry.id)"
                    [attr.aria-current]="activeId() === entry.id ? 'location' : null"
                    class="toc-section-link block py-2.5 text-[13px] leading-relaxed no-underline border-l -ml-px pl-4 transition-colors"
                    [ngClass]="activeId() === entry.id ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-fg'">
                    {{ entry.text }}
                  </a>
                </li>
              </ol>
            </nav>
          </aside>
        </div>

        <!-- Related posts -->
        <section *ngIf="!loading() && related().length" class="container article-shell mt-20" aria-labelledby="related-heading">
          <h2 id="related-heading" class="post-section-title">Keep reading</h2>
          <div class="related-posts">
            <a *ngFor="let post of related()" [routerLink]="['/blog', post.slug]" class="related-card">
              <div class="related-cover" *ngIf="post.cover">
                <img [src]="post.cover" [alt]="post.coverAlt" loading="lazy" />
              </div>
              <span class="related-meta">{{ post.date | date: 'mediumDate' }} · {{ post.readingMinutes }} min read</span>
              <span class="related-title">{{ post.title }}</span>
              <span class="related-action">Read article <span aria-hidden="true">↗</span></span>
            </a>
          </div>
        </section>

        <!-- Previous / next -->
        <nav *ngIf="newer() || older()" class="container article-shell mt-20" aria-label="More posts">
          <div class="grid grid-cols-1 md:grid-cols-2 border-t border-hair">
            <a *ngIf="older() as post" [routerLink]="['/blog', post.slug]" class="group py-8 md:pr-8 text-fg no-underline">
              <span class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">← Older</span>
              <span class="block mt-2 text-[20px] font-medium tracking-[-0.02em] group-hover:text-accent-ink transition-colors">{{ post.title }}</span>
            </a>
            <a *ngIf="newer() as post" [routerLink]="['/blog', post.slug]" class="group py-8 md:pl-8 text-fg no-underline md:text-right md:col-start-2 md:border-l md:border-hair">
              <span class="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Newer →</span>
              <span class="block mt-2 text-[20px] font-medium tracking-[-0.02em] group-hover:text-accent-ink transition-colors">{{ post.title }}</span>
            </a>
          </div>
        </nav>
      </article>
    </main>

    <button *ngIf="!notFound()" type="button" class="back-to-top" (click)="backToTop()"
      [attr.data-hidden]="!showBackToTop()" [attr.tabindex]="showBackToTop() ? 0 : -1"
      aria-label="Back to top">↑</button>

    <p *ngIf="!notFound() && !loading() && meta()" class="reading-left" aria-hidden="true"
      [attr.data-hidden]="progress() < 0.02 || !!resume()" [attr.data-finished]="progress() >= 0.98">
      {{ progress() >= 0.98 ? 'Finished ✓' : minutesLeft() + ' min left' }}
    </p>

    <!-- Returning reader -->
    <div *ngIf="resume() as state" class="resume-bar" role="region" aria-label="Continue reading">
      <p class="resume-text m-0">
        <strong>Pick up where you left off?</strong>
        <span>{{ percent(state.progress) }}% read<ng-container *ngIf="state.headingText"> · {{ state.headingText }}</ng-container></span>
      </p>
      <button type="button" class="resume-go" (click)="resumeReading()">Continue</button>
      <button type="button" class="resume-close" (click)="resume.set(null)" aria-label="Dismiss and read from the top">✕</button>
    </div>

    <!-- Image lightbox -->
    <dialog #imageDialog class="image-viewer" aria-label="Image viewer"
      (cancel)="closeZoom()" (close)="closeZoom()" (click)="onViewerBackdrop($event)">
      <ng-container *ngIf="zoomed() as image">
        <div class="viewer-toolbar">
          <button type="button" (click)="changeZoom(-0.5)" [disabled]="zoomScale() <= 1" aria-label="Zoom out">−</button>
          <output aria-live="polite">{{ zoomScale() * 100 | number: '1.0-0' }}%</output>
          <button type="button" (click)="changeZoom(0.5)" [disabled]="zoomScale() >= 4" aria-label="Zoom in">+</button>
          <button type="button" (click)="zoomScale.set(1)">Fit</button>
          <a [href]="image.src" target="_blank" rel="noopener noreferrer">Open original ↗</a>
          <button type="button" (click)="closeZoom()" autofocus aria-label="Close image viewer">Close ✕</button>
        </div>
        <div class="viewer-viewport" tabindex="0" aria-label="Image; scroll to explore when zoomed">
          <img [src]="image.src" [alt]="image.alt" [style.width.px]="image.width * zoomScale()" />
        </div>
        <p class="viewer-caption">{{ image.alt }} <span>Use + to zoom, then scroll to explore. Escape to close.</span></p>
      </ng-container>
    </dialog>
  `,
  styles: `
    .image-viewer { width: 96vw; max-width: 1600px; max-height: 94dvh; padding: 0; border: 1px solid var(--hair); border-radius: 12px; background: var(--bg); color: var(--fg); overflow: hidden; }
    .image-viewer::backdrop { background: rgb(0 0 0 / 80%); backdrop-filter: blur(5px); }
    .viewer-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 12px; border-bottom: 1px solid var(--hair); }
    .viewer-toolbar button, .viewer-toolbar a { min-height: 44px; padding: 8px 12px; border: 1px solid var(--hair); border-radius: 6px; background: var(--bg); color: var(--fg); font: inherit; font-size: 14px; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
    .viewer-toolbar button:disabled { opacity: .4; cursor: default; }
    .viewer-toolbar output { min-width: 48px; text-align: center; font-size: 14px; }
    .viewer-viewport { height: 65dvh; overflow: auto; overscroll-behavior: contain; background: var(--bg-2); }
    .viewer-viewport img { display: block; max-width: none; height: auto; margin: 0 auto; }
    .viewer-caption { margin: 0; padding: 10px 16px; font-size: 13px; max-height: 12dvh; overflow: auto; }
    .viewer-caption span { display: block; color: var(--muted); margin-top: 4px; }
    .like-button {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 12px 18px;
      border: 1px solid var(--hair-2);
      border-radius: 6px;
      min-height: 44px;
      background: transparent;
      color: var(--fg);
      font: 500 14px/1 var(--sans);
      cursor: pointer;
      transition: border-color 0.15s, color 0.15s, transform 0.15s;
    }
    .like-button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent-ink); }
    .like-button:active:not(:disabled) { transform: scale(0.97); }
    .like-button[aria-pressed='true'] { color: var(--accent-ink); border-color: var(--accent); cursor: default; }
  `
})
export class BlogPostComponent {
  private route = inject(ActivatedRoute);
  private blog = inject(BlogService);
  private reading = inject(ReadingProgressService);
  private title = inject(Title);
  private metaTags = inject(Meta);
  private destroyRef = inject(DestroyRef);

  @ViewChild('content', { static: false }) content?: ElementRef<HTMLElement>;
  @ViewChild('imageDialog', { static: true }) imageDialog?: ElementRef<HTMLDialogElement>;

  readonly slug = signal<string>('');
  readonly loading = signal<boolean>(true);
  readonly notFound = signal<boolean>(false);
  readonly toc = signal<TocEntry[]>([]);
  readonly sectionToc = computed(() => this.toc().filter(entry => entry.depth === 2));
  readonly activeId = signal<string>('');
  readonly progress = signal<number>(0);
  readonly minutesLeft = computed(() => Math.max(1, Math.ceil((this.meta()?.readingMinutes ?? 1) * (1 - this.progress()))));
  /** Saved place from an earlier visit, offered until the reader continues, dismisses or scrolls past it. */
  readonly resume = signal<ReadingState | null>(null);
  readonly stats = signal<BlogStats | null>(null);
  readonly liked = signal<boolean>(false);
  readonly liking = signal(false);
  readonly reactionMessage = signal('');
  readonly retryingStats = signal(false);
  readonly copied = signal<boolean>(false);
  readonly zoomed = signal<{ src: string; alt: string; width: number } | null>(null);
  readonly zoomScale = signal(1);
  private zoomObjectUrl?: string;
  private previousOverflow?: string;

  readonly meta = computed(() => this.blog.posts().find(p => p.slug === this.slug()));
  readonly suggested = computed(() => [...this.blog.posts()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3));
  private readonly index = computed(() => this.blog.posts().findIndex(p => p.slug === this.slug()));
  readonly newer = computed(() => (this.index() > 0 ? this.blog.posts()[this.index() - 1] : undefined));
  readonly older = computed(() => (this.index() >= 0 ? this.blog.posts()[this.index() + 1] : undefined));
  /** Up to three other posts, ranked by shared tags, then recency (the index is newest first). */
  readonly related = computed(() => {
    const tags = new Set(this.meta()?.tags ?? []);
    // Previous / next already link to their neighbours below.
    const skip = new Set([this.slug(), this.newer()?.slug, this.older()?.slug]);
    return this.blog.posts()
      .filter(p => !skip.has(p.slug))
      .map(post => ({ post, shared: post.tags.filter(t => tags.has(t)).length }))
      .filter(r => r.shared > 0)
      .sort((a, b) => b.shared - a.shared)
      .slice(0, 3)
      .map(r => r.post);
  });
  readonly showBackToTop = signal(false);
  /** Count from the comments list once it loads; until then, whatever the stats API reports. */
  readonly loadedComments = signal<number | null>(null);
  readonly commentCount = computed(() => this.loadedComments() ?? this.stats()?.comments);
  readonly canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  readonly shareLinkedIn = computed(
    () => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(this.url())}`
  );
  readonly shareX = computed(
    () =>
      `https://x.com/intent/post?url=${encodeURIComponent(this.url())}&text=${encodeURIComponent(this.meta()?.title ?? '')}`
  );

  private charts: { destroy(): void }[] = [];
  private observer?: IntersectionObserver;
  private headings: HTMLElement[] = [];
  private saveTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.load(params.get('slug') ?? '');
    });
    this.destroyRef.onDestroy(() => this.teardown());

    // The index may arrive after the body, so keep the tab title and description in sync with it.
    effect(() => {
      if (this.notFound()) {
        this.title.setTitle('Post not found · Tanmay Singh');
        this.metaTags.updateTag({ name: 'description', content: 'This post could not be found. Browse recent writing by Tanmay Singh.' });
        return;
      }
      const post = this.meta();
      if (!post) return;
      this.title.setTitle(`${post.title} · Tanmay Singh`);
      this.metaTags.updateTag({ name: 'description', content: post.description });
    });
  }

  private url(): string {
    return `${location.origin}/blog/${this.slug()}`;
  }

  private async load(slug: string): Promise<void> {
    this.teardown();
    this.slug.set(slug);
    this.loading.set(true);
    this.notFound.set(false);
    this.toc.set([]);
    this.progress.set(0);
    this.resume.set(null);
    this.headings = [];
    this.stats.set(null);
    this.loadedComments.set(null);
    this.liking.set(false);
    this.reactionMessage.set('');
    this.liked.set(this.blog.hasLiked(slug));
    window.scrollTo({ top: 0 });

    let markdown: string;
    try {
      markdown = await this.blog.getBody(slug);
    } catch {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }
    if (this.slug() !== slug) return;

    const { html, toc } = renderMarkdown(markdown, slug);
    this.toc.set(toc);
    this.loading.set(false);

    // Change detection has run while the body was fetched, so the article container exists.
    const root = this.content?.nativeElement;
    if (!root) return;
    root.innerHTML = html;
    this.headings = Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'));

    // A shared section link (/blog/post#section) opens at that section; otherwise offer the saved place.
    const hash = decodeURIComponent(location.hash.slice(1));
    const landedOnHash = !!hash && this.scrollToId(hash, 'auto');
    const saved = this.reading.get(slug);
    if (!landedOnHash && saved && saved.progress >= 0.05 && saved.progress < 0.95) this.resume.set(saved);

    this.observeHeadings(root);
    this.loadStats(slug);
    void highlightCode(root);
    const diagrams = renderDiagrams(root);
    this.charts = await renderCharts(root);

    // Diagrams and charts change the page height as they draw, so land on the section again if the reader hasn't moved.
    if (landedOnHash) {
      const landedAt = window.scrollY;
      await diagrams;
      if (this.slug() === slug && Math.abs(window.scrollY - landedAt) < 2) this.scrollToId(hash, 'auto');
    }
  }

  private teardown(): void {
    this.flushReading();
    this.closeZoom();
    this.charts.forEach(chart => chart.destroy());
    this.charts = [];
    this.observer?.disconnect();
  }

  private async loadStats(slug: string): Promise<void> {
    try {
      const viewed = this.viewedThisSession();
      const stats = viewed.includes(slug)
        ? await this.blog.getStats(slug)
        : await this.blog.recordView(slug);
      if (!viewed.includes(slug)) {
        try { sessionStorage.setItem(VIEWED_KEY, JSON.stringify([...viewed, slug])); } catch { /* Optional browser storage. */ }
      }
      if (this.slug() === slug) { this.stats.set(stats); this.reactionMessage.set(''); }
    } catch {
      if (this.slug() === slug) this.reactionMessage.set('Reactions are temporarily unavailable. You can keep reading and try again shortly.');
    }
  }

  async retryStats(): Promise<void> {
    if (this.retryingStats()) return;
    this.retryingStats.set(true);
    this.blog.resetBackoff();
    try { await this.loadStats(this.slug()); } finally { this.retryingStats.set(false); }
  }

  private viewedThisSession(): string[] {
    try {
      return JSON.parse(sessionStorage.getItem(VIEWED_KEY) ?? '[]');
    } catch {
      return [];
    }
  }

  private observeHeadings(root: HTMLElement): void {
    const headings = root.querySelectorAll<HTMLElement>('h2[id]');
    this.observer = new IntersectionObserver(
      entries => {
        const visible = entries.filter(e => e.isIntersecting);
        if (visible.length) this.activeId.set(visible[0].target.id);
      },
      { rootMargin: `-${HEADER_OFFSET}px 0px -65% 0px` }
    );
    headings.forEach(h => this.observer!.observe(h));
  }

  @HostListener('window:scroll')
  onScroll(): void {
    const root = this.content?.nativeElement;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const total = rect.height - window.innerHeight + HEADER_OFFSET;
    const read = HEADER_OFFSET - rect.top;
    this.progress.set(total > 0 ? Math.min(1, Math.max(0, read / total)) : 0);
    this.showBackToTop.set(window.scrollY > window.innerHeight * 1.5);
    this.trackReading();
  }

  /** Saves the reader's place shortly after they stop scrolling. */
  private trackReading(): void {
    if (this.loading() || this.notFound() || !this.slug()) return;
    const progress = this.progress();
    const offered = this.resume();
    // While "pick up where you left off" is showing, an earlier position mustn't overwrite the saved one.
    if (offered && progress <= offered.progress) return;
    if (offered) this.resume.set(null);
    if (progress < 0.03) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveReading(), 400);
  }

  @HostListener('window:pagehide')
  flushReading(): void {
    if (this.saveTimer === undefined) return;
    clearTimeout(this.saveTimer);
    this.saveReading();
  }

  private saveReading(): void {
    this.saveTimer = undefined;
    const slug = this.slug();
    if (!slug || this.notFound()) return;
    const progress = this.progress();
    const heading = this.headings.filter(h => h.getBoundingClientRect().top <= HEADER_OFFSET + 24).pop();
    const headingText = heading ? this.toc().find(entry => entry.id === heading.id)?.text : undefined;
    this.reading.save(slug, { progress, headingId: heading?.id, headingText, finished: progress >= 0.95 });
  }

  resumeReading(): void {
    const state = this.resume();
    this.resume.set(null);
    if (!state) return;
    const smooth = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (state.headingId && this.scrollToId(state.headingId, smooth)) return;
    // No section heading recorded: fall back to the same share of the article.
    const root = this.content?.nativeElement;
    if (!root) return;
    const top = root.getBoundingClientRect().top + window.scrollY;
    const total = root.offsetHeight - window.innerHeight + HEADER_OFFSET;
    window.scrollTo({ top: top - HEADER_OFFSET + state.progress * total, behavior: smooth });
  }

  percent(value: number): number {
    return Math.round(value * 100);
  }

  backToTop(): void {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    history.replaceState(null, '', location.pathname);
  }

  @HostListener('window:keydown.escape')
  closeZoom(): void {
    this.imageDialog?.nativeElement.close();
    this.zoomed.set(null);
    if (this.zoomObjectUrl) URL.revokeObjectURL(this.zoomObjectUrl);
    this.zoomObjectUrl = undefined;
    if (this.previousOverflow !== undefined) document.body.style.overflow = this.previousOverflow;
    this.previousOverflow = undefined;
  }

  changeZoom(delta: number): void {
    this.zoomScale.update(value => Math.min(4, Math.max(1, value + delta)));
  }

  onViewerBackdrop(event: MouseEvent): void {
    const dialog = this.imageDialog?.nativeElement;
    if (!dialog || event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) this.closeZoom();
  }

  private openImage(src: string, alt: string, width: number, height: number): void {
    const fittedWidth = Math.min(width || 1200, window.innerWidth * .94, 1560,
      window.innerHeight * .65 * ((width || 1200) / (height || 630)));
    this.zoomed.set({ src, alt, width: fittedWidth });
    this.zoomScale.set(1);
    this.previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.imageDialog?.nativeElement.showModal();
  }

  scrollToHeading(event: Event, id: string): void {
    event.preventDefault();
    if (!this.scrollToId(id, 'smooth')) return;
    history.replaceState(null, '', `#${id}`);
    const details = (event.currentTarget as HTMLElement | null)?.closest('details');
    if (details) details.open = false;
  }

  private scrollToId(id: string, behavior: ScrollBehavior): boolean {
    const target = document.getElementById(id);
    if (!target) return false;
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET, behavior });
    return true;
  }

  /** Delegated clicks for everything inside the rendered markdown. */
  async onContentClick(event: MouseEvent): Promise<void> {
    const target = event.target as HTMLElement;

    const copy = target.closest<HTMLButtonElement>('[data-copy]');
    if (copy) {
      const panel = copy.closest<HTMLElement>('.blog-code');
      const code = panel?.dataset['code'] !== undefined
        ? decodeURIComponent(panel.dataset['code'])
        : panel?.querySelector('code')?.textContent ?? '';
      const label = copy.querySelector('[data-copy-label]') ?? copy;
      try {
        await navigator.clipboard.writeText(code);
        label.textContent = 'Copied';
        copy.dataset['copied'] = 'true';
      } catch {
        label.textContent = 'Select code';
        const source = panel?.querySelector('code');
        if (source) {
          const range = document.createRange();
          range.selectNodeContents(source);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        }
      }
      setTimeout(() => {
        label.textContent = 'Copy';
        delete copy.dataset['copied'];
      }, 2000);
      return;
    }

    const video = target.closest<HTMLElement>('[data-youtube]');
    if (video) {
      const id = video.dataset['youtube'];
      video.outerHTML = `<div class="blog-video-frame"><iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
      return;
    }

    const imageButton = target.closest<HTMLElement>('[data-zoom]');
    const image = imageButton?.querySelector('img');
    if (image) {
      this.openImage(image.currentSrc || image.src, image.alt, image.naturalWidth, image.naturalHeight);
      return;
    }

    const diagramButton = target.closest<HTMLElement>('[data-zoom-diagram]');
    const diagram = diagramButton?.closest('figure')?.querySelector('svg');
    if (diagram) {
      const copy = diagram.cloneNode(true) as SVGSVGElement;
      const box = diagram.viewBox.baseVal;
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      copy.setAttribute('width', String(box.width || 1200));
      copy.setAttribute('height', String(box.height || 630));
      copy.style.maxWidth = 'none';
      this.zoomObjectUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
      this.openImage(this.zoomObjectUrl, 'Article architecture diagram', box.width, box.height);
      return;
    }

    // The "#" beside a heading: jump there and copy a link to the section.
    const headingLink = target.closest<HTMLAnchorElement>('[data-heading-link]');
    if (headingLink) {
      const id = decodeURIComponent(headingLink.getAttribute('href')!.slice(1));
      this.scrollToHeading(event, id);
      try {
        await navigator.clipboard.writeText(`${this.url()}#${encodeURIComponent(id)}`);
        headingLink.dataset['copied'] = 'Link copied';
      } catch {
        headingLink.dataset['copied'] = 'Link is in the address bar';
      }
      setTimeout(() => delete headingLink.dataset['copied'], 1800);
      return;
    }

    // Base href is "/", so in-page "#id" links would otherwise jump to the home page.
    const anchor = target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (anchor) {
      this.scrollToHeading(event, decodeURIComponent(anchor.getAttribute('href')!.slice(1)));
    }
  }

  async like(): Promise<void> {
    if (this.liked() || this.liking()) return;
    const slug = this.slug();
    this.liking.set(true);
    try {
      const stats = await this.blog.like(slug);
      if (this.slug() === slug) { this.stats.set(stats); this.liked.set(true); this.reactionMessage.set(''); }
    } catch {
      if (this.slug() === slug) this.reactionMessage.set('We couldn’t confirm your like. Please try again shortly.');
    } finally {
      if (this.slug() === slug) this.liking.set(false);
    }
  }

  async copyLink(): Promise<void> {
    await navigator.clipboard.writeText(this.url());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1800);
    this.countShare('copy');
  }

  async nativeShare(): Promise<void> {
    try {
      await navigator.share({ title: this.meta()?.title, url: this.url() });
      this.countShare('native');
    } catch {
      // Dismissing the share sheet rejects too; nothing was shared, so nothing to count.
    }
  }

  /** Best-effort: the share already happened, so a missing or failing API only leaves the count unknown. */
  async countShare(channel: ShareChannel): Promise<void> {
    const slug = this.slug();
    try {
      const stats = await this.blog.recordShare(slug, channel);
      if (this.slug() === slug) this.stats.set(stats);
    } catch { /* Shares API not available yet. */ }
  }

  formatCount(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return new Intl.NumberFormat(undefined, { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
  }

  countTitle(value: number | null | undefined): string | null {
    return value === null || value === undefined ? 'Not available yet' : null;
  }
}
