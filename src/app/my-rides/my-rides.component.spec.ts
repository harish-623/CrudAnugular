import { HttpClient } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { MyRidesComponent } from './my-rides.component';

describe('MyRidesComponent passenger dashboard', () => {
  let component: MyRidesComponent;
  let http: jasmine.SpyObj<HttpClient>;
  const booked = { bookingId: 101, status: 'BOOKED', bookedOn: '2026-12-21T10:00:00',
    rideDetails: { fromLocation: 'Hyderabad', toLocation: 'Bengaluru', rideDate: '2099-01-01', rideTime: '08:00' },
    driverDetails: { driverName: 'Demo Driver' }, seatsBooked: 2 };
  const pending = { bookingId: 102, status: 'pending', bookedOn: '2026-12-22T10:00:00',
    rideDetails: { fromLocation: 'Kurnool', toLocation: 'Hyderabad', rideDate: '2099-01-02' } };
  const past = { bookingId: 103, status: 'BOOKED', rideDetails: { rideDate: '2020-01-01' } };
  const cancelled = { bookingId: 104, status: 'CANCELLED', rideDetails: { rideDate: '2099-01-01' } };

  beforeEach(() => {
    http = jasmine.createSpyObj<HttpClient>('HttpClient', ['get', 'put', 'post']);
    component = new MyRidesComponent(http);
    component.driverId = '123';
    component.today = '2026-12-22';
    component.rides = [{ ...booked }, { ...pending }, { ...past }, { ...cancelled }];
  });

  afterEach(() => component.ngOnDestroy());

  it('derives summary counts from actual booking status and travel date', () => {
    expect(component.totalCount).toBe(4);
    expect(component.upcomingCount).toBe(2);
    expect(component.pendingCount).toBe(1);
    expect(component.historyCount).toBe(2);
  });

  it('filters and searches booking references, route and driver', () => {
    component.setFilter('upcoming');
    component.search = 'kurnool';
    expect(component.visibleRides.map(ride => ride.bookingId)).toEqual([102]);
    component.search = 'demo driver';
    expect(component.visibleRides.map(ride => ride.bookingId)).toEqual([101]);
    component.clearFilters();
    expect(component.visibleRides.length).toBe(4);
  });

  it('sorts without modifying the original booking list', () => {
    expect(component.visibleRides[0].bookingId).toBe(102);
    component.sort = 'soonest';
    expect(component.visibleRides[0].bookingId).toBe(103);
    expect(component.rides[0].bookingId).toBe(101);
  });

  it('keeps a past BOOKED ride historical without inventing completion', () => {
    expect(component.statusLabel(past)).toBe('Confirmed');
    expect(component.isHistory(past)).toBeTrue();
    expect(component.canManage(past)).toBeFalse();
    expect(component.canManage(cancelled)).toBeFalse();
    expect(component.canManage(booked)).toBeTrue();
  });

  it('loads empty datasets without calling the OTP API', () => {
    http.get.and.returnValue(of({ result: 'Success', rideCount: 0 }));
    component.refresh();
    expect(component.loading).toBeFalse();
    expect(component.errorMessage).toBe('');
    expect(component.totalCount).toBe(0);
    expect(http.get.calls.count()).toBe(1);
  });

  it('distinguishes network errors from empty bookings', () => {
    http.get.and.returnValue(throwError(() => new Error('network error')));
    component.refresh();
    expect(component.loading).toBeFalse();
    expect(component.errorMessage).not.toBe('');
  });

  it('fetches a boarding code only on demand and hides it locally', () => {
    const ride = component.rides[0];
    http.get.and.returnValue(of({ otp: '012345' }));
    component.toggleOtp(ride);
    expect(http.get.calls.count()).toBe(1);
    expect(ride.otp).toBe('012345');
    component.toggleOtp(ride);
    expect(ride.otp).toBeUndefined();
    expect(http.get.calls.count()).toBe(1);
    component.toggleOtp(component.rides[3]);
    expect(http.get.calls.count()).toBe(1);
  });

  it('requires confirmation and refreshes cancellation status', () => {
    const ride = component.rides[0];
    component.cancelRide(ride);
    expect(http.put).not.toHaveBeenCalled();
    component.askCancel(ride);
    http.put.and.returnValue(of({ result: 'Success' }));
    http.get.and.returnValue(of({ result: 'Success', rides: [{ ...ride, status: 'CANCELLED' }] }));
    component.cancelRide(ride);
    expect(http.put.calls.count()).toBe(1);
    expect(component.noticeType).toBe('success');
    expect(component.canManage(component.rides[0])).toBeFalse();
  });

  it('does not report success when the API rejects cancellation', () => {
    const ride = component.rides[0];
    component.askCancel(ride);
    http.put.and.returnValue(of({ result: 'Failed' }));
    component.cancelRide(ride);
    expect(component.noticeType).toBe('error');
    expect(http.get).not.toHaveBeenCalled();
    expect(component.rides[0].status).toBe('BOOKED');
  });
  it('shows ongoing trips and only enables reviews for eligible completed bookings', () => {
    const active = { ...booked, rideDetails: { ...booked.rideDetails, status: 'ONGOING' } };
    expect(component.statusLabel(active)).toBe('In progress');
    expect(component.canManage(active)).toBeFalse();
    expect(component.canReview(booked)).toBeFalse();
    expect(component.canReview({ ...booked, status: 'COMPLETED', reviewEligible: false })).toBeFalse();
    const completed = { ...booked, status: 'COMPLETED', reviewEligible: true };
    expect(component.canReview(completed)).toBeTrue();
    component.openReview(completed);
    component.submitReview(completed);
    expect(http.post).not.toHaveBeenCalled();
    component.rating = 5;
    component.feedback = ' Great trip ';
    http.post.and.returnValue(of({ rating: 5, feedback: 'Great trip' }));
    component.submitReview(completed);
    expect(http.post).toHaveBeenCalledWith(jasmine.stringMatching(/\/ratings$/), { bookingId: 101, rating: 5, feedback: 'Great trip' });
    expect(component.canReview(completed)).toBeFalse();
    expect(component.noticeType).toBe('success');
  });
});
