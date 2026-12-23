import { Routes } from '@angular/router';
import { HomeComponent } from './features/home/home.component';

export const routes: Routes = [
  {
    path: 'admin',
    title: 'Analytics · Tanmay Singh',
    loadComponent: () => import('./features/admin/admin.component').then(m => m.AdminComponent)
  },
  {
    path: '',
    title: 'Tanmay Singh | Java Full-Stack Developer & Engineer',
    component: HomeComponent
  },
  {
    path: 'blog',
    title: 'Java & System Design Blog · Tanmay Singh',
    loadComponent: () =>
      import('./features/blog/blog-list.component').then(m => m.BlogListComponent)
  },
  {
    path: 'blog/:slug',
    loadComponent: () =>
      import('./features/blog/blog-post.component').then(m => m.BlogPostComponent)
  },
  {
    path: 'play',
    title: 'Dino run · Tanmay Singh',
    data: { game: true },
    loadComponent: () => import('./features/not-found/dino-not-found.component').then(m => m.DinoNotFoundComponent)
  },
  {
    path: 'sudoku',
    title: 'Sudoku · Tanmay Singh',
    loadComponent: () => import('./features/sudoku/sudoku.component').then(m => m.SudokuComponent)
  },
  {
    path: '**',
    title: 'Page not found · Tanmay Singh',
    loadComponent: () => import('./features/not-found/dino-not-found.component').then(m => m.DinoNotFoundComponent)
  }
];
