import { HttpClient, HttpParams } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { ApproveRequestComponent } from './approve-request.component';
import { BookingToastService } from '../booking-toast.component';
import { environment } from '../../environments/environment';

describe('Booking request decisions', () => {
  let component: ApproveRequestComponent;
  let http: jasmine.SpyObj<HttpClient>;
  let toast: jasmine.SpyObj<BookingToastService>;
  // The ride ID deliberately equals the passenger ID; their matching numbers are not self-booking.
  const request = { bookingId: 42, id: 7, passengerID: 7, passengerName: 'Test passenger',
    from: 'Hyderabad', to: 'Bengaluru', date: '2099-01-01', time: '08:00',
    seatsBooked: 2, status: 'Pending' };

  beforeEach(() => {
    http = jasmine.createSpyObj<HttpClient>('HttpClient', ['get', 'post']);
    toast = jasmine.createSpyObj<BookingToastService>('BookingToastService', ['show']);
    component = new ApproveRequestComponent(http, toast);
    component.driverId = 99;
    component.pendingRequests = [request];
    http.get.and.returnValue(of({ success: true, rides: [] }));
  });
  afterEach(() => component.ngOnDestroy());

  it('approves the passenger request and refreshes without redirecting', () => {
    http.post.and.returnValue(of({ result: 'Success' }));
    component.approveRequest(request);
    const args = http.post.calls.mostRecent().args;
    expect(args[0]).toBe(environment.apiUrl + '/approve-ride/42');
    const params = (args[2] as { params: HttpParams }).params;
    expect(params.get('passengerId')).toBe('7');
    expect(params.get('rideId')).toBe('7');
    expect(params.get('seatsBooked')).toBe('2');
    expect(toast.show).toHaveBeenCalledWith('success', 'Booking request approved', 'Test passenger has 2 confirmed seats on your ride.');
    expect(component.pendingRequests).toEqual([]);
    expect(http.get).toHaveBeenCalledWith(environment.apiUrl + '/99/pending-bookings');
  });
  it('declines using the actual passenger, not the signed-in driver ID', () => {
    http.post.and.returnValue(of({ result: 'Success' }));
    component.rejectRequest(request);
    const args = http.post.calls.mostRecent().args;
    expect(args[0]).toBe(environment.apiUrl + '/reject-ride/42');
    const params = (args[2] as { params: HttpParams }).params;
    expect(params.get('passengerId')).toBe('7');
    expect(params.get('seatsBooked')).toBeNull();
    expect(toast.show).toHaveBeenCalledWith('info', 'Booking request declined', jasmine.any(String));
  });
  it('never displays confirmation when the server rejects an approval', () => {
    http.post.and.returnValue(of({ result: 'Failed', message: 'Not enough seats' }));
    component.approveRequest(request);
    expect(toast.show).toHaveBeenCalledWith('error', 'Approval unsuccessful', 'Not enough seats');
    expect(component.pendingRequests.length).toBe(1);
    expect(http.get).not.toHaveBeenCalled();
  });
  it('prevents duplicate decisions while a request is pending', () => {
    const response = new Subject<any>();
    http.post.and.returnValue(response);
    component.approveRequest(request);
    component.rejectRequest(request);
    expect(http.post.calls.count()).toBe(1);
    expect(component.workingId).toBe(42);
    response.next({ result: 'Success' });
    expect(component.workingId).toBeNull();
  });
  it('reports a network error without removing the request', () => {
    http.post.and.returnValue(throwError(() => ({ status: 503 })));
    component.rejectRequest(request);
    expect(toast.show).toHaveBeenCalledWith('error', 'Could not decline request', jasmine.any(String));
    expect(component.pendingRequests.length).toBe(1);
    expect(component.workingId).toBeNull();
  });
});
