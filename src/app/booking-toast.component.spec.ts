import { BookingToast, BookingToastService } from './booking-toast.component';

describe('Shared booking notifications', () => {
  let service: BookingToastService;
  let notices: BookingToast[];
  beforeEach(() => {
    jasmine.clock().install();
    service = new BookingToastService();
    notices = [];
    service.toasts$.subscribe(items => notices = items);
  });
  afterEach(() => { service.clear(); jasmine.clock().uninstall(); });

  it('automatically dismisses success notifications but leaves errors visible', () => {
    service.show('success', 'Booking request approved', 'Seats are confirmed');
    service.show('error', 'Approval unsuccessful', 'Try again');
    expect(notices.length).toBe(2);
    jasmine.clock().tick(8001);
    expect(notices.length).toBe(1);
    expect(notices[0].tone).toBe('error');
  });
  it('pauses the dismissal clock and restarts after reading', () => {
    const id = service.show('info', 'Booking request sent', 'Awaiting approval');
    service.pause(id);
    jasmine.clock().tick(9000);
    expect(notices.length).toBe(1);
    service.resume(id);
    jasmine.clock().tick(8001);
    expect(notices.length).toBe(0);
  });
  it('limits the queue and clears on sign-out', () => {
    for (let i = 0; i < 4; i++) service.show('success', 'Notice ' + i, 'Test');
    expect(notices.length).toBe(3);
    expect(notices[0].title).toBe('Notice 1');
    service.clear();
    expect(notices).toEqual([]);
  });
});
