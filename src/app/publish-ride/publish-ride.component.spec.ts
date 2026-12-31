import { PlacePickerComponent } from '../place-picker.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { PublishRideComponent } from './publish-ride.component';
import { environment } from 'src/environments/environment';

describe('PublishRideComponent', () => {
  let component: PublishRideComponent;
  let fixture: ComponentFixture<PublishRideComponent>;
  let requests: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [PlacePickerComponent, HttpClientTestingModule, FormsModule, RouterTestingModule],
      declarations: [PublishRideComponent]
    });
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PublishRideComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    requests.verify();
    localStorage.clear();
  });

  function signIn(): void {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('driverId', '7');
  }

  function verifyDriver(eligible: boolean): void {
    signIn();
    fixture.detectChanges();
    requests.expectOne(environment.apiUrl + '/eligible/7').flush({ eligible });
    fixture.detectChanges();
  }

  function enterRide(): void {
    component.leavingFrom = 'Hyderabad';
    component.goingTo = 'Bangalore';
    component.date = '2099-01-01';
    component.time = '08:00';
    component.passengerLimit = 3;
    component.carType = 'Sedan';
    component.amount = 500;
    component.instantBooking = true;
  }

  it('offers a sign-in link to guests without calling the API', () => {
    fixture.detectChanges();
    expect(component.eligibility).toBe('sign-in');
    expect(fixture.nativeElement.textContent).toContain('Sign in to publish your ride');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    requests.expectNone(environment.apiUrl + '/eligible/7');
  });

  it('requires driver approval and prevents publishing while unverified', () => {
    verifyDriver(false);
    expect(fixture.nativeElement.textContent).toContain('Driver verification required');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    component.publishRide();
    requests.expectNone(environment.apiUrl + '/publish/7');
  });

  it('publishes Hyderabad to Bangalore with exactly three spare seats', () => {
    verifyDriver(true);
    enterRide();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#ride-passengers').textContent).toContain('3 seats');
    component.publishRide();
    component.publishRide(); // no duplicate while pending
    const request = requests.expectOne(environment.apiUrl + '/publish/7');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(jasmine.objectContaining({
      fromLocation: 'Hyderabad', toLocation: 'Bangalore', passengerLimit: 3,
      rideDate: '2099-01-01', rideTime: '08:00', amount: 500, instantBooking: true
    }));
    request.flush({ id: 42, passengerLimit: 3 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('3 seats are now available');
    expect(fixture.nativeElement.textContent).toContain('View my published rides');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('rejects invalid seat counts and identical locations before posting', () => {
    verifyDriver(true);
    enterRide();
    component.passengerLimit = 0;
    component.publishRide();
    expect(component.errorMessage).toContain('available passenger seats');
    component.passengerLimit = 3;
    component.goingTo = 'Hyderabad';
    component.publishRide();
    expect(component.errorMessage).toContain('different');
    requests.expectNone(environment.apiUrl + '/publish/7');
  });

  it('respects the backend verification restriction if approval is revoked', () => {
    verifyDriver(true);
    enterRide();
    component.publishRide();
    requests.expectOne(environment.apiUrl + '/publish/7').flush({ message: 'Driver licence verification required' },
      { status: 403, statusText: 'Forbidden' });
    expect(component.eligibility).toBe('verification-required');
    expect(component.loading).toBeFalse();
  });

  it('provides a retry after eligibility request fails', () => {
    signIn();
    fixture.detectChanges();
    requests.expectOne(environment.apiUrl + '/eligible/7').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.eligibility).toBe('error');
    component.checkEligibility();
    requests.expectOne(environment.apiUrl + '/eligible/7').flush({ eligible: true });
    expect(component.eligibility).toBe('eligible');
  });

  it('fills a suggested fare and keeps a driver-edited amount on later estimates', () => {
    verifyDriver(true);
    component.setCoordinates('from', {lat: 17.38, lon: 78.47});
    requests.expectNone(environment.apiUrl + '/places/estimate');
    component.setCoordinates('to', {lat: 12.97, lon: 77.59});
    const first = requests.expectOne(environment.apiUrl + '/places/estimate');
    expect(first.request.body).toEqual({fromLat:17.38, fromLon:78.47, toLat:12.97, toLon:77.59});
    first.flush({distanceKm: 575.4, suggestedFare: 575, ratePerKm: 1, source: 'ROAD', durationMinutes: 480});
    expect(component.amount).toBe(575);
    component.changeFare(455);
    component.setCoordinates('to', {lat: 13.1, lon: 77.6});
    requests.expectOne(environment.apiUrl + '/places/estimate').flush({
      distanceKm: 490.1, suggestedFare: 490, ratePerKm: 1, source: 'STRAIGHT_LINE'
    });
    expect(component.amount).toBe(455);
    component.changeFare(450);
    component.useSuggestedFare();
    expect(component.amount).toBe(490);
    component.setCoordinates('to', null);
    expect(component.fareEstimate).toBeNull();
    expect(component.amount).toBeNull();
  });
});
