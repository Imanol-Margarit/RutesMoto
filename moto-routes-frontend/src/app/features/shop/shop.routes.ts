import { Routes } from '@angular/router';
import { authGuard } from '../../auth/auth.guard';

export const SHOP_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/shop-home/shop-home').then((m) => m.ShopHome)
  },
  {
    path: 'rutas',
    loadComponent: () => import('./pages/shop-list/shop-list').then((m) => m.ShopList)
  },
  {
    path: 'wishlist',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/shop-wishlist/shop-wishlist').then((m) => m.ShopWishlist)
  },
  {
    path: 'cart',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/shop-cart/shop-cart').then((m) => m.ShopCart)
  },
  {
    path: 'checkout',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/shop-checkout/shop-checkout').then((m) => m.ShopCheckout)
  },
  {
    path: 'rutas/:slug',
    loadComponent: () => import('./pages/shop-detail/shop-detail').then((m) => m.ShopDetail)
  }
];
