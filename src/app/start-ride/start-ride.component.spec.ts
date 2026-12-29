import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { StartRideComponent } from './start-ride.component';
import { environment } from '../../environments/environment';

describe('StartRideComponent lifecycle', () => {
  let component: StartRideComponent;
  let http: jasmine.SpyObj<HttpClient>;
  const trip = { rideId: 8, fromLocation: 'Hyderabad', toLocation: 'Bengaluru',
    rideDate: '2099-01-01', rideTime: '08:00', status: 'ACTIVE', canStart: true, canComplete: false,
    passengers: [{ bookingId: 12, name: 'Passenger', seatsBooked: 2, status: 'BOOKED', otpVerified: false }] };

  beforeEach(() => {
    http = jasmine.createSpyObj<HttpClient>('HttpClient', ['get', 'post']);
    component = new StartRideComponent({ snapshot: { paramMap: { get: () => '8' } } } as unknown as ActivatedRoute,
      http, jasmine.createSpyObj<Router>('Router', ['navigate']));
    http.get.and.returnValue(of({ ...trip, passengers: trip.passengers.map(p => ({ ...p })) }));
    component.ngOnInit();
  });
  afterEach(() => component.ngOnDestroy());

  it('loads a driver-owned trip and sends the OTP only in the request body', () => {
    expect(http.get).toHaveBeenCalledWith(`${environment.apiUrl}/ride/8/trip`);
    const passenger = component.trip!.passengers[0];
    passenger.otp = '4321';
    http.post.and.returnValue(of({ result: 'Success' }));
    component.verify(passenger);
    expect(http.post).toHaveBeenCalledWith(`${environment.apiUrl}/ride/verify-otp`, { bookingId: 12, otp: '4321' });
    expect(passenger.otpVerified).toBeTrue();
    expect(passenger.otp).toBe('');
    expect(component.trip!.status).toBe('ACTIVE');
  });
  it('requires acknowledgment for unboarded bookings and dedicated start action', () => {
    component.startTrip();
    expect(http.post).not.toHaveBeenCalled();
    component.acknowledgeUnboarded = true;
    http.post.and.returnValue(of({ result: 'Success', trip: { ...trip, status: 'ONGOING', canStart: false, canComplete: true } }));
    component.startTrip();
    expect(component.trip!.status).toBe('ONGOING');
    expect(http.post).toHaveBeenCalledWith(`${environment.apiUrl}/ride/8/start`, { acknowledgeUnboarded: true });
  });
  it('does not start early or report completion before server confirmation', () => {
    component.trip!.canStart = false;
    component.acknowledgeUnboarded = true;
    component.startTrip();
    component.completeTrip();
    expect(http.post).not.toHaveBeenCalled();
    component.trip!.canComplete = true;
    component.confirmComplete = true;
    http.post.and.returnValue(of({ result: 'Failed', message: 'Try again' }));
    component.completeTrip();
    expect(component.errorMessage).toBe('Try again');
    expect(component.trip!.status).not.toBe('COMPLETED');
    http.post.and.returnValue(of({ result: 'Success', trip: { ...trip, status: 'COMPLETED', canStart: false, canComplete: false } }));
    component.completeTrip();
    expect(component.trip!.status).toBe('COMPLETED');
  });
});
