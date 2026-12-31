import { fromEvent, merge, Observable, timer, defer } from 'rxjs';
import { filter, finalize, takeUntil, throttleTime } from 'rxjs/operators';

/** Refresh remote data, not the browser or the Angular route. */
export const PAGE_REFRESH_MS = 15000;

export class PageRefresh {
  private requests = 0;
  get busy(): boolean { return this.requests > 0; }

  watch(destroy$: Observable<unknown>, refresh: () => void): void {
    merge(timer(PAGE_REFRESH_MS, PAGE_REFRESH_MS),
      fromEvent(window, 'focus'), fromEvent(document, 'visibilitychange')).pipe(
      filter(() => document.visibilityState !== 'hidden' && !!localStorage.getItem('token')),
      throttleTime(1000),
      filter(() => !this.busy),
      takeUntil(destroy$)
    ).subscribe(() => refresh());
  }

  /** Keep a request in flight until completion, failure or cancellation. */
  track<T>(request: Observable<T>): Observable<T> {
    return defer(() => {
      this.requests++;
      return request.pipe(finalize(() => { this.requests--; }));
    });
  }
}

/** Retain existing objects on unchanged responses to avoid unnecessary DOM churn. */
export function sameData<T>(previous: T, next: T): T {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
