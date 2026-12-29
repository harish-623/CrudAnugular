import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { NotificationCenterComponent, InboxItem } from './notification-center.component';
import { environment } from '../environments/environment';

describe('NotificationCenterComponent', () => {
  const url = environment.apiUrl + '/notifications';
  const row: InboxItem = { id: 13, event: 'BOOKING_REQUEST', title: 'New booking request',
    message: 'A passenger requested seats.', destination: 'DRIVER_REQUESTS',
    rideId: 1, bookingId: 8, createdAt: '2026-12-29T09:00:00Z', readAt: null };
  let fixture: ComponentFixture<NotificationCenterComponent>;
  let http: HttpTestingController;
  beforeEach(() => {
    localStorage.setItem('token', 'demo-token');
    spyOnProperty(document, 'hidden', 'get').and.returnValue(false);
    TestBed.configureTestingModule({ imports: [NotificationCenterComponent, HttpClientTestingModule, RouterTestingModule] });
    fixture = TestBed.createComponent(NotificationCenterComponent);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { fixture.destroy(); http.verify(); localStorage.clear(); });
  function page(items: InboxItem[], unreadCount: number, nextBefore: number | null = null): void {
    http.expectOne(req => req.url === url).flush({ items: items.map(i => ({ ...i })), unreadCount, nextBefore });
  }
  it('polls automatically and loads current history when the bell opens', fakeAsync(() => {
    fixture.detectChanges(); tick();
    page([row], 1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.notification-count').textContent.trim()).toBe('1');
    fixture.componentInstance.toggle(); page([row], 1, 13);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inbox-list').textContent).toContain('New booking request');
    tick(10000);
    page([row], 2);
    expect(fixture.componentInstance.unreadCount).toBe(2);
    fixture.destroy();
    tick(10000);
    http.expectNone(req => req.url === url);
  }));
  it('keeps history, marks one notification read and uses a cutoff for bulk read', fakeAsync(() => {
    fixture.detectChanges(); tick(); page([row], 2);
    const component = fixture.componentInstance;
    component.toggle(); page([row], 2);
    component.markRead(component.items[0]);
    http.expectOne(url + '/13/read').flush(null);
    page([{ ...row, readAt: '2026-12-29T09:01:00Z' }], 1);
    expect(component.items[0].readAt).not.toBeNull();
    component.markAll();
    const bulk = http.expectOne(req => req.url === url + '/read-all' && req.params.get('throughId') === '13');
    expect(bulk.request.method).toBe('PATCH');
    bulk.flush(null);
    page([{ ...row, readAt: '2026-12-29T09:01:00Z' }], 0);
    expect(component.items.length).toBe(1);
    fixture.destroy();
  }));
  it('clears previous account history when a new session becomes active', fakeAsync(() => {
    fixture.detectChanges(); tick(); page([row], 1);
    localStorage.setItem('token', 'other-token');
    fixture.componentInstance.sessionChanged();
    expect(fixture.componentInstance.items).toEqual([]);
    expect(fixture.componentInstance.unreadCount).toBe(0);
    page([], 0);
    fixture.destroy();
  }));
});
