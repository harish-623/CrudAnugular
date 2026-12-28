import { PlacePickerComponent } from '../place-picker.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HomepageComponent } from './homepage.component';
import { RevealDirective } from '../reveal.directive';
import { environment } from 'src/environments/environment';

describe('HomepageComponent', () => {
  let fixture: ComponentFixture<HomepageComponent>;
  let requests: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [PlacePickerComponent, RouterTestingModule, HttpClientTestingModule, FormsModule],
      declarations: [HomepageComponent, RevealDirective]
    });
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HomepageComponent);
  });

  afterEach(() => {
    requests.verify();
    localStorage.clear();
  });

  it('hides Publish a ride from signed-out visitors', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).toBeNull();
  });

  it('recognizes a token-based session without a stored username', () => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('driverId', '7');
    fixture.detectChanges();
    expect(fixture.componentInstance.isLoggedIn).toBeTrue();
    requests.expectOne(environment.apiUrl + '/user/7/profile-image-base64').flush('');
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).not.toBeNull();
  });

  it('searches the configured map service only after an explicit action and selects the result', () => {
    localStorage.setItem('token', 'test-token');
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#leaving-from') as HTMLInputElement;
    input.value = 'Gachibowli';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    requests.expectNone(req => req.url.endsWith('/places/search'));
    const button = fixture.nativeElement.querySelector('app-place-picker .place-search') as HTMLButtonElement;
    button.click();
    const req = requests.expectOne(r => r.url === environment.apiUrl + '/places/search' && r.params.get('q') === 'Gachibowli');
    req.flush([{ value: 'Gachibowli, Hyderabad', label: 'Gachibowli, Hyderabad, Telangana, India' }]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.place-results li button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.leavingFrom).toBe('Gachibowli, Hyderabad');
  });

  it('keeps manual entry when the geocoder is unavailable', () => {
    localStorage.setItem('token', 'test-token');
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#going-to') as HTMLInputElement;
    input.value = 'Bengaluru';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    requests.expectOne(r => r.url.endsWith('/places/search')).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Map search is unavailable');
    expect(fixture.componentInstance.goingTo).toBe('Bengaluru');
  });

  it('removes the home Publish a ride action on sign out', () => {
    localStorage.setItem('token', 'test-token');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).not.toBeNull();
    localStorage.clear();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).toBeNull();
  });

  it('does not show a Publish a ride action to administrators', () => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('role', 'ADMIN');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).toBeNull();
  });
});
