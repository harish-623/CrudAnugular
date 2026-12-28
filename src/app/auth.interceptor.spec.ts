import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { AuthInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { ImageLoaderService } from './image-loader.service';
import { LoginComponent } from './login/login.component';
import { environment } from 'src/environments/environment';

describe('AuthInterceptor', () => {
  const api = environment.apiUrl;
  let http: HttpClient;
  let requests: HttpTestingController;
  let router: jasmine.SpyObj<Router>;
  let auth: AuthService;
  let popup: jasmine.Spy;

  beforeEach(() => {
    localStorage.clear();
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    popup = spyOn(window, 'alert');
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: Router, useValue: router },
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }
      ]
    });
    http = TestBed.inject(HttpClient);
    requests = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    requests.verify();
    localStorage.clear();
  });

  function expectNoSessionExpiry(): void {
    expect(popup).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  }

  it('shows only Invalid email or password when the login API returns 401', fakeAsync(() => {
    const component = new LoginComponent(
      new FormBuilder(), {} as ImageLoaderService, http, router, auth,
      { snapshot: { queryParamMap: convertToParamMap({}) } } as ActivatedRoute
    );
    component.loginForm.setValue({ email: 'test@example.test', password: 'wrong-password' });
    component.onSubmitLogin();

    const request = requests.expectOne(api + '/login');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({ success: false, message: 'Invalid username or password' },
      { status: 401, statusText: 'Unauthorized' });

    expect(component.loginError).toBe('Invalid email or password');
    expect(component.loading).toBeFalse();
    expectNoSessionExpiry();
    tick(5000);
  }));

  it('returns to publish ride after a successful login', () => {
    const component = new LoginComponent(
      new FormBuilder(), {} as ImageLoaderService, http, router, auth,
      { snapshot: { queryParamMap: convertToParamMap({ returnTo: '/publish-ride' }) } } as ActivatedRoute
    );
    component.loginForm.setValue({ email: 'test@example.test', password: 'test-password' });
    component.onSubmitLogin();
    requests.expectOne(api + '/login').flush({ success: true, id: 7, token: 'test-token', eemergencyEmail: 'N/A' });
    expect(router.navigate).toHaveBeenCalledWith(['/publish-ride']);
    expect(localStorage.getItem('driverId')).toBe('7');
  });

  it('does not attach a stale token or expire the session on a login request', () => {
    localStorage.setItem('token', 'old-token');
    auth.login('test@example.test', 'wrong-password').subscribe({ error: () => {} });
    const request = requests.expectOne(api + '/login');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({}, { status: 401, statusText: 'Unauthorized' });

    expectNoSessionExpiry();
    expect(localStorage.getItem('token')).toBe('old-token');
  });

  it('passes registration and password reset errors to their forms', () => {
    localStorage.setItem('token', 'old-token');
    for (const endpoint of ['/register', '/send?email=test%40example.test', '/forgetSend', '/verify', '/reset-password']) {
      http.post(api + endpoint, {}).subscribe({ error: () => {} });
      const request = requests.expectOne(api + endpoint);
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    expectNoSessionExpiry();
  });

  it('clears authentication state and redirects when a protected request returns 401', () => {
    localStorage.setItem('token', 'session-token');
    localStorage.setItem('driverId', '123');
    localStorage.setItem('unrelated-setting', 'keep');
    auth.setLoggedIn(true);
    let loggedIn: boolean | undefined;
    const subscription = auth.isLoggedIn$.subscribe(value => loggedIn = value);
    http.get(api + '/myrides/123').subscribe({ error: () => {} });
    const request = requests.expectOne(api + '/myrides/123');
    expect(request.request.headers.get('Authorization')).toBe('Bearer session-token');
    request.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('driverId')).toBeNull();
    expect(localStorage.getItem('unrelated-setting')).toBe('keep');
    expect(loggedIn).toBeFalse();
    expect(popup).toHaveBeenCalledOnceWith('Session expired. Please login again.');
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login']);
    subscription.unsubscribe();
  });

  it('keeps the session when a protected request returns 403 Forbidden', () => {
    localStorage.setItem('token', 'session-token');
    http.get(api + '/myrides/456').subscribe({ error: () => {} });
    requests.expectOne(api + '/myrides/456')
      .flush({}, { status: 403, statusText: 'Forbidden' });

    expect(localStorage.getItem('token')).toBe('session-token');
    expectNoSessionExpiry();
  });

  it('does not show a session-expired popup for an anonymous 401', () => {
    http.get(api + '/myrides/123').subscribe({ error: () => {} });
    const request = requests.expectOne(api + '/myrides/123');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    expectNoSessionExpiry();
  });

  it('does not attach a token or expire the session on unrelated requests', () => {
    localStorage.setItem('token', 'session-token');
    const external = 'http://localhost:5000/chat';
    const similarPath = api + '-other/myrides/123';
    for (const url of [external, similarPath, 'assets/logo.png']) {
      http.get(url).subscribe({ error: () => {} });
      const request = requests.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush({}, { status: 401, statusText: 'Unauthorized' });
    }
    expectNoSessionExpiry();
    expect(localStorage.getItem('token')).toBe('session-token');
  });

  it('handles simultaneous rejected requests only once', () => {
    localStorage.setItem('token', 'session-token');
    http.get(api + '/myrides/123').subscribe({ error: () => {} });
    http.get(api + '/driver/123').subscribe({ error: () => {} });
    const first = requests.expectOne(api + '/myrides/123');
    const second = requests.expectOne(api + '/driver/123');
    first.flush({}, { status: 401, statusText: 'Unauthorized' });
    second.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(popup).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not log out a newer session because an old request failed', () => {
    localStorage.setItem('token', 'old-token');
    http.get(api + '/myrides/123').subscribe({ error: () => {} });
    const request = requests.expectOne(api + '/myrides/123');
    localStorage.setItem('token', 'new-token');
    request.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(localStorage.getItem('token')).toBe('new-token');
    expectNoSessionExpiry();
  });
});
