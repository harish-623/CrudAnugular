import { Injectable } from '@angular/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from 'src/environments/environment';

const PUBLIC_AUTH_ENDPOINTS = new Set([
  '/login', '/register', '/send', '/forgetSend', '/verify', '/reset-password'
]);
const SESSION_KEYS = ['token', 'id', 'driverId', 'emergencyEmail', 'username', 'userToken', 'role'];

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private router: Router, private authService: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const endpoint = this.apiEndpoint(req.url);
    // Public authentication failures belong to the corresponding form, not
    // the session-expiry handler. Never attach the session token to them or
    // to requests outside the configured Vyro API (e.g. chat or images).
    if (endpoint === null || PUBLIC_AUTH_ENDPOINTS.has(endpoint)) {
      return next.handle(req);
    }

    const token = localStorage.getItem('token');
    if (!token) {
      return next.handle(req);
    }

    const authReq = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` }
    });

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        // 401 on an authenticated API request means the session was rejected.
        // 403 is a permissions error, not an expired session. Compare the
        // token to avoid logging out a new session or handling parallel 401s twice.
        if (error.status === 401 && localStorage.getItem('token') === token) {
          SESSION_KEYS.forEach(key => localStorage.removeItem(key));
          this.authService.setLoggedIn(false);
          alert('Session expired. Please login again.');
          this.router.navigate(['/login']);
        }

        return throwError(() => error);
      })
    );
  }

  private apiEndpoint(url: string): string | null {
    const api = new URL(environment.apiUrl, window.location.origin);
    const request = new URL(url, window.location.origin);
    const basePath = api.pathname.replace(/\/+$/, '');
    if (request.origin !== api.origin ||
        (request.pathname !== basePath && !request.pathname.startsWith(basePath + '/'))) {
      return null;
    }

    return request.pathname.slice(basePath.length).replace(/\/+$/, '');
  }
}
