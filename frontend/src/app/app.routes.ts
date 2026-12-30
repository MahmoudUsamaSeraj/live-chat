import type { Routes } from '@angular/router'

// Each page is loaded on demand, so visitors do not download the dashboard.
export const routes: Routes = [
  {
    path: 'admin',
    title: 'Chat dashboard',
    loadComponent: () => import('./admin/admin-page').then((m) => m.AdminPage),
  },
  {
    path: '**',
    title: 'Live chat',
    loadComponent: () => import('./visitor/visitor-page').then((m) => m.VisitorPage),
  },
]
