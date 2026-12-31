import { fakeAsync, tick } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { PAGE_REFRESH_MS, PageRefresh, sameData } from './page-refresh';

describe('PageRefresh', () => {
  let oldToken: string | null;
  beforeEach(() => {
    oldToken = localStorage.getItem('token');
    localStorage.setItem('token', 'test-session');
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue('visible');
  });
  afterEach(() => {
    if (oldToken === null) localStorage.removeItem('token');
    else localStorage.setItem('token', oldToken);
  });

  it('polls while signed in and stops on destruction', fakeAsync(() => {
    const live = new PageRefresh();
    const destroy$ = new Subject<void>();
    const refresh = jasmine.createSpy('refresh');
    live.watch(destroy$, refresh);
    tick(PAGE_REFRESH_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    tick(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    destroy$.next();
    tick(PAGE_REFRESH_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(1);
  }));

  it('skips an in-flight request, then resumes polling', fakeAsync(() => {
    const live = new PageRefresh();
    const destroy$ = new Subject<void>();
    const refresh = jasmine.createSpy('refresh');
    const request = new Subject<void>();
    live.track(request).subscribe();
    live.watch(destroy$, refresh);
    tick(PAGE_REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();
    request.complete();
    expect(live.busy).toBeFalse();
    tick(PAGE_REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
    destroy$.next();
    tick(1000);
  }));

  it('pauses after sign out and refreshes on returning focus', fakeAsync(() => {
    const live = new PageRefresh();
    const destroy$ = new Subject<void>();
    const refresh = jasmine.createSpy('refresh');
    live.watch(destroy$, refresh);
    localStorage.removeItem('token');
    tick(PAGE_REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();
    localStorage.setItem('token', 'test-session');
    window.dispatchEvent(new Event('focus'));
    expect(refresh).toHaveBeenCalledTimes(1);
    destroy$.next();
    tick(1000);
  }));

  it('retains identity when the data is unchanged', () => {
    const original = [{ id: 1, status: 'PENDING' }];
    expect(sameData(original, [{ id: 1, status: 'PENDING' }])).toBe(original);
    expect(sameData(original, [{ id: 1, status: 'BOOKED' }])).not.toBe(original);
  });
});
