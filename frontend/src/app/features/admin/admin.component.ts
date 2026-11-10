import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { Insights, PostInsight } from '../../core/models/portfolio.model';
import { AdminChartComponent } from './admin-chart.component';

@Component({
  selector: 'app-admin', imports: [CommonModule, FormsModule, AdminChartComponent],
  templateUrl: './admin.component.html', styleUrl: './admin.component.scss'
})
export class AdminComponent implements OnInit, OnDestroy {
  email = ''; password = '';
  authenticated = signal(false); busy = signal(false); checking = signal(true);
  error = signal(''); data = signal<Insights | null>(null);
  query = signal(''); sort = signal<'views' | 'readers' | 'likes' | 'shares' | 'comments' | 'readingSeconds'>('views');
  posts = computed(() => [...(this.data()?.posts ?? [])].filter(p => p.slug.includes(this.query().toLowerCase())).sort((a, b) => b[this.sort()] - a[this.sort()]));
  top = computed(() => [...(this.data()?.posts ?? [])].sort((a, b) => b.views - a.views).slice(0, 8));
  labels = computed(() => this.top().map(p => this.title(p.slug)));
  views = computed(() => this.top().map(p => p.views));
  readers = computed(() => this.top().map(p => p.readers));
  engagement = computed(() => { const s = this.data()?.site; return s ? [s.likes, s.shares, s.comments] : []; });
  cards = computed(() => { const s = this.data()?.site; return s ? [
    { label: 'Page views', value: s.pageViews.toLocaleString(), detail: 'Across the whole site' },
    { label: 'Unique visitors', value: s.visitors.toLocaleString(), detail: 'Recorded visitor IDs' },
    { label: 'Post views', value: s.postViews.toLocaleString(), detail: 'Visits to your writing' },
    { label: 'Average visit', value: this.duration(s.avgVisitSeconds), detail: 'Active time per visitor' },
    { label: 'Likes', value: s.likes.toLocaleString(), detail: 'Reader appreciation' },
    { label: 'Shares', value: s.shares.toLocaleString(), detail: 'Recorded share actions' },
    { label: 'Comments', value: s.comments.toLocaleString(), detail: 'Published conversations' },
    { label: 'Active time', value: this.duration(s.timeOnSiteSeconds), detail: 'Total time on site' }
  ] : []; });
  constructor(private meta: Meta) {}
  ngOnInit() { this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' }); void this.refresh(); }
  ngOnDestroy() { this.meta.removeTag('name="robots"'); }
  title(slug: string) { return slug.replace(/-/g, ' '); }
  duration(seconds: number) { return seconds >= 3600 ? `${(seconds / 3600).toFixed(1)}h` : seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`; }
  async login() {
    this.busy.set(true); this.error.set('');
    try {
      const res = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: this.email, password: this.password }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Unable to sign in.');
      this.password = ''; this.authenticated.set(true); await this.refresh();
    } catch (e) { this.error.set(e instanceof Error ? e.message : 'Unable to sign in.'); }
    finally { this.busy.set(false); }
  }
  async refresh() {
    this.busy.set(true); this.error.set('');
    try {
      const res = await fetch('/api/admin', { cache: 'no-store' });
      if (res.status === 401) { this.authenticated.set(false); this.data.set(null); return; }
      this.authenticated.set(true);
      if (!res.ok) throw new Error('Stats are unavailable. Check the backend connection and server API key, then retry.');
      this.data.set(await res.json());
    } catch (e) { this.error.set(e instanceof Error ? e.message : 'Could not load statistics.'); }
    finally { this.busy.set(false); this.checking.set(false); }
  }
  async logout() {
    this.busy.set(true);
    try {
      const res = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) });
      if (!res.ok) throw new Error('Could not sign out. Please retry.');
      this.authenticated.set(false); this.data.set(null); this.error.set('');
    } catch { this.error.set('Could not sign out. Please retry.'); }
    finally { this.busy.set(false); }
  }
}
