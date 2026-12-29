import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { RideDetailsComponent } from './ride-details.component';
import { BookingToastService } from '../booking-toast.component';

describe('Passenger booking notifications', () => {
  let component: RideDetailsComponent;
  let http: jasmine.SpyObj<HttpClient>;
  let router: jasmine.SpyObj<Router>;
  let toast: jasmine.SpyObj<BookingToastService>;

  beforeEach(() => {
    http = jasmine.createSpyObj<HttpClient>('HttpClient', ['post']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    toast = jasmine.createSpyObj<BookingToastService>('BookingToastService', ['show']);
    localStorage.setItem('driverId', '7');
    localStorage.setItem('token', 'test-token');
    component = new RideDetailsComponent({} as ActivatedRoute, http, router, toast);
    component.rideId = 12;
    component.ride = { state: 'ACTIVE', status: 'ACTIVE', riderName: { id: 99 }, passengerLimit: 3, instantBooking: false };
    component.loading = false;
  });
  afterEach(() => { component.ngOnDestroy(); localStorage.removeItem('driverId'); localStorage.removeItem('token'); });

  it('shows a pending notification and navigates to My rides after sending a request', () => {
    http.post.and.returnValue(of({ result: 'Success' }));
    component.bookRide();
    expect(toast.show).toHaveBeenCalledWith('info', 'Booking request sent', jasmine.any(String));
    expect(router.navigate).toHaveBeenCalledWith(['/my-rides']);
  });
  it('distinguishes an instantly confirmed booking', () => {
    component.ride.instantBooking = true;
    http.post.and.returnValue(of({ result: 'Success' }));
    component.bookRide();
    expect(toast.show).toHaveBeenCalledWith('success', 'Ride confirmed', jasmine.any(String));
  });
  it('does not navigate or show success when a booking is rejected', () => {
    http.post.and.returnValue(of({ result: 'Failed', message: 'Seat unavailable' }));
    component.bookRide();
    expect(toast.show).toHaveBeenCalledWith('error', 'Booking unsuccessful', 'Seat unavailable');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
