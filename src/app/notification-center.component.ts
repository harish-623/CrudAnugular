import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, ElementRef, EventEmitter, HostListener, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, map, merge, of, Subject, switchMap, takeUntil, timer } from 'rxjs';
import { environment } from '../environments/environment';

export interface InboxItem {
  id: number;
  event: string;
  title: string;
  message: string;
  destination: 'DRIVER_REQUESTS' | 'PASSENGER_RIDES' | 'DRIVER_RIDES' | 'VERIFICATION';
  rideId: number | null;
  bookingId: number | null;
  createdAt: string;
  readAt: string | null;
}
export interface InboxPage {
  items: InboxItem[];
  unreadCount: number;
  nextBefore: number | null;
}

@Component({
  selector: 'app-notification-center',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './notification-center.component.html',
  styleUrls: ['./notification-center.component.css']
})
export class NotificationCenterComponent implements OnInit, OnDestroy {
  @Output() opened = new EventEmitter<void>();
  @ViewChild('bell') bell?: ElementRef<HTMLButtonElement>;
  private readonly url = environment.apiUrl + '/notifications';
  private readonly refresh$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();
  private session = localStorage.getItem('token');
  private before: number | null = null;
  items: InboxItem[] = [];
  unreadCount = 0;
  nextBefore: number | null = null;
  isOpen = false;
  loading = true;
  error = '';
  changing = false;
  get olderPage(): boolean { return this.before !== null; }

  constructor(private http: HttpClient, private router: Router, private host: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    // Foreground near-real-time refresh. One cancellable request at a time; never
    // store private inbox data in browser storage or poll once the component is destroyed.
    merge(timer(0, 10000), this.refresh$).pipe(
      switchMap(() => {
        this.syncSession();
        const token = this.session;
        if (!token || (document.hidden && !this.isOpen)) return of(null);
        let params = new HttpParams().set('limit', '20');
        if (this.before !== null) params = params.set('before', String(this.before));
        return this.http.get<InboxPage>(this.url, { params }).pipe(
          map(page => ({ page, token, failed: false })),
          catchError(() => of({ page: null, token, failed: true }))
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe(result => {
      if (!result || result.token !== localStorage.getItem('token')) return;
      this.loading = false;
      if (result.failed || !result.page) {
        this.error = 'Could not refresh notifications. Try again.';
        return;
      }
      this.error = '';
      this.items = result.page.items;
      this.unreadCount = result.page.unreadCount;
      this.nextBefore = result.page.nextBefore;
    });
  }

  private syncSession(): void {
    const token = localStorage.getItem('token');
    if (token === this.session) return;
    this.session = token;
    this.items = [];
    this.unreadCount = 0;
    this.nextBefore = null;
    this.before = null;
    this.isOpen = false;
    this.loading = true;
    this.error = '';
    this.changing = false;
  }

  @HostListener('window:storage')
  sessionChanged(): void { this.syncSession(); this.refresh$.next(); }
  @HostListener('document:visibilitychange')
  visibilityChanged(): void { if (!document.hidden) this.refresh$.next(); }

  toggle(): void {
    this.syncSession();
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.opened.emit();
      this.before = null;
      this.refresh$.next();
    }
  }
  close(restoreFocus = false): void {
    this.isOpen = false;
    if (restoreFocus) this.bell?.nativeElement.focus();
  }
  @HostListener('document:click', ['$event'])
  outside(event: MouseEvent): void {
    if (this.isOpen && event.target instanceof Node && !this.host.nativeElement.contains(event.target)) this.close();
  }
  @HostListener('document:keydown.escape', ['$event'])
  escape(event: KeyboardEvent): void {
    if (this.isOpen) { event.preventDefault(); this.close(true); }
  }

  newest(): void { this.before = null; this.refreshPage(); }
  older(): void {
    if (this.nextBefore === null) return;
    this.before = this.nextBefore;
    this.refreshPage();
  }
  refreshPage(): void {
    this.items = [];
    this.loading = true;
    this.error = '';
    this.nextBefore = null;
    this.refresh$.next();
  }

  markRead(item: InboxItem, navigate = false): void {
    if (this.changing || !this.session || this.session !== localStorage.getItem('token')) return;
    if (item.readAt) { if (navigate) this.go(item); return; }
    const token = this.session;
    this.changing = true;
    this.http.patch<void>(this.url + '/' + item.id + '/read', {}).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        if (token !== localStorage.getItem('token')) return;
        this.changing = false;
        item.readAt = new Date().toISOString();
        this.unreadCount = Math.max(0, this.unreadCount - 1);
        this.refresh$.next();
        if (navigate) this.go(item);
      },
      error: () => {
        if (token !== localStorage.getItem('token')) return;
        this.changing = false;
        this.error = 'Could not mark the notification as read. Try again.';
      }
    });
  }

  markAll(): void {
    if (this.changing || this.olderPage || !this.items.length || !this.unreadCount ||
        !this.session || this.session !== localStorage.getItem('token')) return;
    const token = this.session;
    this.changing = true;
    this.http.patch<void>(this.url + '/read-all', {}, {
      params: new HttpParams().set('throughId', String(this.items[0].id))
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        if (token !== localStorage.getItem('token')) return;
        this.changing = false;
        this.refresh$.next();
      },
      error: () => {
        if (token !== localStorage.getItem('token')) return;
        this.changing = false;
        this.error = 'Could not mark notifications as read. Try again.';
      }
    });
  }

  go(item: InboxItem): void {
    this.close();
    if (['PASSENGER_MESSAGE', 'DRIVER_MESSAGE'].includes(item.event) && item.bookingId && Number.isSafeInteger(item.bookingId)) {
      this.router.navigate(['/journey/chat', item.bookingId], item.event === 'PASSENGER_MESSAGE' ? { queryParams: { from: 'driver' } } : {});
      return;
    }
    // Only fixed internal destinations are supported, never server-supplied URLs.
    switch (item.destination) {
      case 'DRIVER_REQUESTS': this.router.navigate(['/approve-request']); break;
      case 'DRIVER_RIDES': this.router.navigate(['/my-publish-rides']); break;
      case 'VERIFICATION': this.router.navigate(['/driver-registration']); break;
      case 'PASSENGER_RIDES':
        this.router.navigate(['/my-rides'], { queryParams: { driverId: localStorage.getItem('driverId') } }); break;
    }
  }

  trackItem(index: number, item: InboxItem): number { return item.id; }

  ngOnDestroy(): void {
    this.destroy$.next(); this.destroy$.complete();
    this.refresh$.complete(); this.items = [];
  }
}
