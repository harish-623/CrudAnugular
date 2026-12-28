import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AppComponent } from './app.component';
import { AuthService } from './auth.service';
import { BehaviorSubject } from 'rxjs';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { FloatingSupportComponent } from './floating-support.component';

describe('AppComponent', () => {
  let loggedIn: BehaviorSubject<boolean>;
  beforeEach(() => {
    localStorage.clear();
    loggedIn = new BehaviorSubject(false);
    TestBed.configureTestingModule({
    imports: [RouterTestingModule, HttpClientTestingModule, FloatingSupportComponent],
    declarations: [AppComponent],
    providers: [{
      provide: AuthService,
      useValue: {
        isLoggedIn$: loggedIn.asObservable(),
        setLoggedIn: jasmine.createSpy('setLoggedIn')
      }
    }]
  });
  });
  afterEach(() => localStorage.clear());

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have as title 'my-login-app'`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('my-login-app');
  });

  it('should render the VyroPool brand', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand__wordmark')?.textContent).toContain('VyroPool');
    expect(compiled.querySelector('a[href="/publish-ride"]')?.textContent).toContain('Publish ride');
  });

  it('anchors support controls outside the animated route content', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-floating-support .sos-button')).not.toBeNull();
    expect(root.querySelector('app-floating-support .vyro-chat-launcher')).not.toBeNull();
    expect(root.querySelector('.app-main app-floating-support')).toBeNull();
  });

  it('shows a dedicated admin menu for an administrator and traveler menu after sign out', () => {
    localStorage.setItem('role', 'ADMIN');
    localStorage.setItem('token', 'test-token');
    loggedIn.next(true);
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('nav a[href="/admin/driver-verification"]')?.textContent).toContain('Admin dashboard');
    expect(root.querySelector('nav a[href="/publish-ride"]')).toBeNull();
    expect(root.querySelector('app-floating-support')).toBeNull();
    localStorage.clear();
    loggedIn.next(false);
    fixture.detectChanges();
    expect(root.querySelector('nav a[href="/admin/driver-verification"]')).toBeNull();
    expect(root.querySelector('nav a[href="/publish-ride"]')).not.toBeNull();
  });
});
