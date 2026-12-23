import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from '../../../app.routes';
import { GameDockComponent } from './game-dock.component';
import { GAMES } from './games';

@Component({ template: '' })
class BlankComponent {}

describe('Game dock', () => {
  it('shows one labelled link per game, except in games, articles and admin', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: BlankComponent }])] });
    const fixture = TestBed.createComponent(GameDockComponent);
    const links = async (url: string) => {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
      return [...fixture.nativeElement.querySelectorAll('a')] as HTMLAnchorElement[];
    };
    for (const url of ['/', '/#work', '/blog']) expect(await links(url)).toHaveLength(GAMES.length);
    expect((await links('/'))[0].getAttribute('aria-label')).toBe('Play Dino run');
    for (const url of ['/play', '/sudoku', '/blog/some-post', '/admin']) expect(await links(url)).toHaveLength(0);
  });

  it('only lists games that have a route', () => {
    const paths = routes.map(route => '/' + route.path);
    for (const game of GAMES) expect(paths).toContain(game.href);
  });
});
