import { Routes } from '@angular/router';

export const BOOKINGS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/bookings-list/bookings-list').then((m) => m.BookingsList)
  }
];
