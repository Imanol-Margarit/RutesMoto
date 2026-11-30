import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

type QueryParams = Record<string, string | number | boolean>;
/** Cabeceras extra de una petición (p. ej. If-Match o Idempotency-Key). */
export type ApiHeaders = Record<string, string>;

/**
 * Único punto de acceso a HttpClient. Cada método devuelve una Promise,
 * así los servicios y componentes usan async/await.
 * withCredentials: el navegador envía la cookie de sesión (access_token) en cada petición.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  get<T>(path: string, params?: QueryParams): Promise<T> {
    return firstValueFrom(
      this.http
        .get<T>(this.url(path), { params, withCredentials: true })
        .pipe(timeout(environment.apiTimeoutMs))
    );
  }

  post<T>(path: string, body: unknown, headers?: ApiHeaders): Promise<T> {
    return firstValueFrom(
      this.http
        .post<T>(this.url(path), body, { headers, withCredentials: true })
        .pipe(timeout(environment.apiTimeoutMs))
    );
  }

  patch<T>(path: string, body: unknown, headers?: ApiHeaders): Promise<T> {
    return firstValueFrom(
      this.http
        .patch<T>(this.url(path), body, { headers, withCredentials: true })
        .pipe(timeout(environment.apiTimeoutMs))
    );
  }

  put<T>(path: string, body: unknown, headers?: ApiHeaders): Promise<T> {
    return firstValueFrom(
      this.http
        .put<T>(this.url(path), body, { headers, withCredentials: true })
        .pipe(timeout(environment.apiTimeoutMs))
    );
  }

  delete<T>(path: string, headers?: ApiHeaders): Promise<T> {
    return firstValueFrom(
      this.http
        .delete<T>(this.url(path), { headers, withCredentials: true })
        .pipe(timeout(environment.apiTimeoutMs))
    );
  }

  private url(path: string): string {
    return `${environment.apiUrl}/${path.replace(/^\/+/, '')}`;
  }
}