import { ElementRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { BookingToastService } from '../booking-toast.component';
import { DriverPublishRidesComponent } from './driver-publish-rides.component';
import { environment } from '../../environments/environment';

describe('Published ride cancellation dialog', () => {
  let component: DriverPublishRidesComponent;
  let http: jasmine.SpyObj<HttpClient>;
  let toast: jasmine.SpyObj<BookingToastService>;
  let dialog: { open: boolean; showModal: jasmine.Spy; close: jasmine.Spy };

  beforeEach(() => {
    http = jasmine.createSpyObj<HttpClient>('HttpClient', ['get', 'put']);
    toast = jasmine.createSpyObj<BookingToastService>('BookingToastService', ['show']);
    component = new DriverPublishRidesComponent({} as ActivatedRoute, http,
      jasmine.createSpyObj<Router>('Router', ['navigate']), toast);
    component.driverId = 9;
    component.loading = false;
    component.rides = [{ rideId: 42, status: 'ACTIVE', fromLocation: 'Hyderabad', toLocation: 'Bengaluru' }];
    dialog = { open: false, showModal: jasmine.createSpy('showModal'), close: jasmine.createSpy('close') };
    dialog.showModal.and.callFake(() => { dialog.open = true; });
    dialog.close.and.callFake(() => { dialog.open = false; });
    component.cancelDialog = new ElementRef(dialog as unknown as HTMLDialogElement);
    http.get.and.returnValue(of({ result: 'Success', rideCount: 1, rides: [{ rideId: 42, status: 'CANCELLED' }] }));
  });
  afterEach(() => component.ngOnDestroy());

  it('opens an in-page dialog without cancelling the ride', () => {
    component.cancelRide(42);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(component.pendingCancellation?.rideId).toBe(42);
    expect(http.put).not.toHaveBeenCalled();
    component.closeCancellation();
    expect(dialog.open).toBeFalse();
    expect(component.pendingCancellation).toBeNull();
    expect(http.put).not.toHaveBeenCalled();
  });
  it('treats Escape as retaining the ride', () => {
    component.cancelRide(42);
    const event = { preventDefault: jasmine.createSpy('preventDefault') } as unknown as Event;
    component.cancelWithEscape(event);
    expect(dialog.open).toBeFalse();
    expect(http.put).not.toHaveBeenCalled();
  });
  it('only sends cancellation after the explicit confirmation, then refreshes', () => {
    http.put.and.returnValue(of('Ride cancelled successfully'));
    component.cancelRide(42);
    component.confirmCancellation();
    expect(http.put.calls.mostRecent().args as unknown[]).toEqual([environment.apiUrl + '/cancel/42/driver/9', {}, { responseType: 'text' }]);
    expect(toast.show).toHaveBeenCalledWith('success', 'Published ride cancelled', jasmine.any(String));
    expect(http.get).toHaveBeenCalled();
    expect(component.rides[0].status).toBe('CANCELLED');
  });
  it('prevents duplicate cancellation while the API is pending', () => {
    http.put.and.returnValue(new Subject<string>());
    component.cancelRide(42);
    component.cancelRide(42);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    component.confirmCancellation();
    component.confirmCancellation();
    expect(http.put).toHaveBeenCalledTimes(1);
  });
  it('shows a styled error if cancellation fails', () => {
    http.put.and.returnValue(throwError(() => ({ status: 400 })));
    component.cancelRide(42);
    component.confirmCancellation();
    expect(toast.show).toHaveBeenCalledWith('error', 'Unable to cancel ride', jasmine.any(String));
    expect(component.rides[0].status).toBe('ACTIVE');
  });
});
