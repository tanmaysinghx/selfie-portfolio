import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { BlogService } from '../../core/services/blog.service';
import { PageLayoutService } from '../../core/services/page-layout.service';
import { DinoNotFoundComponent } from './dino-not-found.component';

const originalDialogClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

describe('Missing-page routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideRouter(routes), provideHttpClient(), provideHttpClientTesting(),
      { provide: BlogService, useValue: {
        posts: signal([]), hasLiked: () => false,
        getBody: () => Promise.reject(new Error('Post not found'))
      } }
    ] });
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    // JSDOM does not implement the browser's dialog methods.
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: vi.fn() });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (originalDialogClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalDialogClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  it('shows the game for arbitrary URLs without redirecting the address', async () => {
    const harness = await RouterTestingHarness.create();
    for (const url of ['/dinosor', '/dindmdjdjdjdjkd', '/unavailable/deeper/path']) {
      await harness.navigateByUrl(url, DinoNotFoundComponent);
      expect(TestBed.inject(Router).url).toBe(url);
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('This page ran away.');
    }
    expect(TestBed.inject(PageLayoutService).immersive()).toBe(true);
    await harness.navigateByUrl('/');
    expect(TestBed.inject(PageLayoutService).immersive()).toBe(false);
    expect(harness.routeNativeElement?.tagName.toLowerCase()).toBe('app-home');
  });

  it('opens the game from the menu with the site header still showing', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/play', DinoNotFoundComponent);
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Dino run.');
    expect(harness.routeNativeElement?.textContent).not.toContain('404');
    expect(TestBed.inject(PageLayoutService).immersive()).toBe(false);
  });

  it('uses the same game for a missing blog post', async () => {
    const harness = await RouterTestingHarness.create('/blog/not-a-real-post');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/blog/not-a-real-post');
    expect(harness.routeNativeElement?.querySelector('app-dino-not-found')).toBeTruthy();
    expect(harness.routeNativeElement?.querySelectorAll('a')).toHaveLength(0);
  });
});
