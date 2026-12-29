import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { Router } from '@angular/router';
import { AppComponent } from './app.component';
import { AuthService } from './auth.service';
import { BehaviorSubject } from 'rxjs';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { BookingToastComponent } from './booking-toast.component';
import { FloatingSupportComponent } from './floating-support.component';

describe('AppComponent', () => {
  let loggedIn: BehaviorSubject<boolean>;
  beforeEach(() => {
    localStorage.clear();
    loggedIn = new BehaviorSubject(false);
    TestBed.configureTestingModule({
    imports: [RouterTestingModule, HttpClientTestingModule, FloatingSupportComponent, BookingToastComponent],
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

  function signInUser(): void {
    localStorage.setItem('role', 'USER');
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('driverId', '7');
    loggedIn.next(true);
  }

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

  it('should render the VyroPool brand without Publish ride for guests', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand__wordmark')?.textContent).toContain('VyroPool');
    expect(compiled.querySelector('a[href="/publish-ride"]')).toBeNull();
    expect(compiled.querySelector('nav a[href="/login"]')?.textContent).toContain('Sign in');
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
    expect(root.querySelector('nav a[href="/publish-ride"]')).toBeNull();
  });

  it('groups rider actions into driving and account disclosures, without admin links', () => {
    signInUser();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.site-header--traveler')).not.toBeNull();
    expect(root.querySelector('nav a[href="/admin/driver-verification"]')).toBeNull();
    expect(root.querySelector('.traveler-actions .publish-nav')?.textContent).toContain('Publish ride');
    const driving = root.querySelector('#driving-trigger') as HTMLButtonElement;
    const account = root.querySelector('#account-trigger') as HTMLButtonElement;
    const drivingMenu = root.querySelector('#driving-menu') as HTMLElement;
    const accountMenu = root.querySelector('#account-menu') as HTMLElement;
    expect(drivingMenu.hidden).toBeTrue();
    expect(accountMenu.hidden).toBeTrue();
    driving.click();
    fixture.detectChanges();
    expect(drivingMenu.hidden).toBeFalse();
    expect(drivingMenu.querySelector('a[href="/my-publish-rides"]')).not.toBeNull();
    expect(drivingMenu.querySelector('a[href="/approve-request"]')).not.toBeNull();
    account.click();
    fixture.detectChanges();
    expect(drivingMenu.hidden).toBeTrue();
    expect(accountMenu.hidden).toBeFalse();
    expect(accountMenu.textContent).toContain('My profile');
    expect(accountMenu.textContent).toContain('Sign out');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(accountMenu.hidden).toBeTrue();
  });

  it('preserves navigation to passenger rides and profile with the signed-in ID', () => {
    signInUser();
    const fixture = TestBed.createComponent(AppComponent);
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('.traveler-links > button') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/my-rides'], { queryParams: { driverId: '7' } });
    (root.querySelector('#account-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    (root.querySelector('#account-menu button') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/profile'], { queryParams: { driverId: '7' } });
    expect(fixture.componentInstance.openDropdown).toBeNull();
  });

  it('removes Publish ride immediately after normal user sign out', () => {
    signInUser();
    const fixture = TestBed.createComponent(AppComponent);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('nav a[href="/publish-ride"]')).not.toBeNull();
    fixture.componentInstance.logout();
    fixture.detectChanges();
    expect(root.querySelector('nav a[href="/publish-ride"]')).toBeNull();
    expect(root.querySelector('nav a[href="/login"]')).not.toBeNull();
    expect(root.querySelector('nav a[href="/register"]')).not.toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('shows mobile navigation only for signed-in travelers, with driver requests accessible', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.componentInstance.mobileApp = true;
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.mobile-tab-bar')).toBeNull();
    signInUser();
    fixture.detectChanges();
    expect(root.classList.contains('mobile-traveler')).toBeTrue();
    expect(root.querySelectorAll('.mobile-tab-bar > *').length).toBe(5);
    expect(root.querySelector('.mobile-tab-bar a[href="/publish-ride"]')).not.toBeNull();
    spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/my-publish-rides');
    fixture.detectChanges();
    expect(root.querySelector('.mobile-driver-tabs a[href="/approve-request"]')).not.toBeNull();
    localStorage.setItem('role', 'ADMIN');
    loggedIn.next(true);
    fixture.detectChanges();
    expect(root.querySelector('.mobile-tab-bar')).toBeNull();
    expect(root.querySelector('.mobile-driver-tabs')).toBeNull();
  });

  it('retains the web navigation in the normal web build', () => {
    signInUser();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.componentInstance.mobileApp = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mobile-tab-bar')).toBeNull();
    expect(fixture.nativeElement.querySelector('.publish-nav')).not.toBeNull();
  });
});
