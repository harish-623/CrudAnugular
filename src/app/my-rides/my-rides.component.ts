import { PageRefresh } from '../page-refresh';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil } from 'rxjs';
import { RideReview } from '../driver-ratings.component';
import { environment } from '../../environments/environment';

interface Booking {
  bookingId: number | string;
  status?: string;
  seatsBooked?: number;
  review?: RideReview | null;
  reviewEligible?: boolean;
  bookedOn?: string;
  driverDetails?: { driverName?: string };
  rideDetails?: {
    fromLocation?: string;
    toLocation?: string;
    rideDate?: string;
    rideTime?: string;
    carType?: string;
    status?: string;
    startedAt?: string;
    completedAt?: string;
  };
  otp?: string;
  otpState?: 'loading' | 'visible' | 'unavailable' | 'error';
}

interface BookingResponse {
  result?: string;
  rideCount?: number;
  rides?: Booking[];
  message?: string;
}

type RideFilter = 'all' | 'upcoming' | 'pending' | 'history';
type RideSort = 'latest' | 'soonest';

const TERMINAL_STATUSES = new Set([
  'CANCELLED', 'CANCELED', 'REJECTED', 'COMPLETED', 'EXPIRED'
]);

@Component({
  selector: 'app-my-rides',
  templateUrl: './my-rides.component.html',
  styleUrls: ['./my-rides.component.css']
})
export class MyRidesComponent implements OnInit, OnDestroy {
  rides: Booking[] = [];
  loading = true;
  errorMessage = '';
  notice = '';
  noticeType: 'success' | 'info' | 'error' = 'info';
  driverId = '';
  filter: RideFilter = 'all';
  sort: RideSort = 'latest';
  search = '';
  confirmingId: string | null = null;
  cancellingId: string | null = null;
  reviewingId: string | null = null;
  reviewSaving = false;
  rating = 0;
  feedback = '';
  reviewError = '';
  today = this.localDay(new Date());
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();

  readonly filters: { key: RideFilter; label: string }[] = [
    { key: 'all', label: 'All bookings' },
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'pending', label: 'Pending' },
    { key: 'history', label: 'Ride history' }
  ];

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    // Use the signed-in passenger ID, rather than a user-editable query parameter.
    this.driverId = localStorage.getItem('driverId') || localStorage.getItem('id') || '';
    if (!localStorage.getItem('token') || !this.driverId) {
      this.driverId = '';
      this.loading = false;
      this.errorMessage = 'Sign in to see your bookings.';
      return;
    }
    this.refresh();
    this.live.watch(this.destroy$, () => this.refresh(undefined, true));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    // Ride OTPs are kept only in component memory and never in browser storage.
    this.rides.forEach(ride => { ride.otp = undefined; });
  }

  get totalCount(): number { return this.rides.length; }
  get upcomingCount(): number { return this.rides.filter(ride => this.isUpcoming(ride)).length; }
  get pendingCount(): number { return this.rides.filter(ride => this.isPending(ride)).length; }
  get historyCount(): number { return this.rides.filter(ride => this.isHistory(ride)).length; }

  countFor(filter: RideFilter): number {
    switch (filter) {
      case 'upcoming': return this.upcomingCount;
      case 'pending': return this.pendingCount;
      case 'history': return this.historyCount;
      default: return this.totalCount;
    }
  }

  get visibleRides(): Booking[] {
    const search = this.search.trim().toLowerCase();
    const rides = this.rides.filter(ride => {
      if (this.filter === 'upcoming' && !this.isUpcoming(ride)) return false;
      if (this.filter === 'pending' && !this.isPending(ride)) return false;
      if (this.filter === 'history' && !this.isHistory(ride)) return false;
      return !search || [
        ride.bookingId, ride.driverDetails?.driverName, ride.rideDetails?.fromLocation,
        ride.rideDetails?.toLocation, this.statusLabel(ride)
      ].some(value => String(value ?? '').toLowerCase().includes(search));
    });
    return rides.sort((a, b) => {
      if (this.sort === 'soonest') {
        const aDay = this.rideDay(a);
        const bDay = this.rideDay(b);
        if (!aDay) return bDay ? 1 : 0;
        if (!bDay) return -1;
        return (aDay + (a.rideDetails?.rideTime || '')).localeCompare(
          bDay + (b.rideDetails?.rideTime || ''));
      }
      const aTime = Date.parse(a.bookedOn || '');
      const bTime = Date.parse(b.bookedOn || '');
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });
  }

  statusKey(ride: Booking): string {
    const status = (ride.status || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    return status === 'BOOKED' && ride.rideDetails?.status === 'ONGOING' ? 'IN_PROGRESS' : status;
  }

  statusLabel(ride: Booking): string {
    switch (this.statusKey(ride)) {
      case 'BOOKED': return 'Confirmed';
      case 'PENDING': return 'Pending approval';
      case 'CANCELLED':
      case 'CANCELED': return 'Cancelled';
      case 'REJECTED': return 'Rejected';
      case 'COMPLETED': return 'Completed';
      case 'EXPIRED': return 'Not boarded / expired';
      case 'IN_PROGRESS':
      case 'STARTED': return 'In progress';
      default: return ride.status || 'Status unavailable';
    }
  }

  statusTone(ride: Booking): string {
    switch (this.statusKey(ride)) {
      case 'BOOKED':
      case 'COMPLETED': return 'positive';
      case 'PENDING': return 'pending';
      case 'CANCELLED':
      case 'CANCELED':
      case 'REJECTED': return 'negative';
      default: return 'neutral';
    }
  }

  isHistory(ride: Booking): boolean {
    const status = this.statusKey(ride);
    if (TERMINAL_STATUSES.has(status)) return true;
    // An explicitly ongoing ride isn't historical just because it started yesterday.
    if (status === 'IN_PROGRESS' || status === 'STARTED') return false;
    const day = this.rideDay(ride);
    return day !== '' && day < this.today;
  }

  isUpcoming(ride: Booking): boolean {
    if (this.isHistory(ride)) return false;
    const day = this.rideDay(ride);
    const status = this.statusKey(ride);
    return (day !== '' && day >= this.today) || status === 'IN_PROGRESS' || status === 'STARTED';
  }

  isPending(ride: Booking): boolean {
    return this.statusKey(ride) === 'PENDING' && !this.isHistory(ride);
  }

  // Preserve the existing API rule: only confirmed bookings can be cancelled
  // and history never exposes boarding OTPs; the API decides if a current booking is eligible.
  canManage(ride: Booking): boolean {
    return this.statusKey(ride) === 'BOOKED' && !this.isHistory(ride) && !!ride.bookingId;
  }

  rideDay(ride: Booking): string {
    const value = ride.rideDetails?.rideDate?.trim() || '';
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(value);
    if (!match) return '';
    const day = [match[1], match[2], match[3]].join('-');
    const check = new Date(day + 'T12:00:00');
    return Number.isFinite(check.getTime()) && this.localDay(check) === day ? day : '';
  }

  dateLabel(ride: Booking): string {
    const day = this.rideDay(ride);
    return day ? new Date(day + 'T12:00:00').toLocaleDateString('en-IN', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    }) : ride.rideDetails?.rideDate || 'Date unavailable';
  }

  bookedLabel(ride: Booking): string {
    const timestamp = Date.parse(ride.bookedOn || '');
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric'
    }) : '';
  }

  initials(ride: Booking): string {
    return (ride.driverDetails?.driverName || 'Driver').trim().split(/\s+/)
      .slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('') || 'D';
  }

  setFilter(filter: RideFilter): void {
    this.filter = filter;
    this.confirmingId = null;
  }

  clearFilters(): void {
    this.filter = 'all';
    this.search = '';
    this.sort = 'latest';
    this.confirmingId = null;
  }

  refresh(cancelledBookingId?: string, silent = false): void {
    if (!this.driverId || this.reviewSaving || this.live.busy || this.cancellingId) return;
    if (silent && (this.loading || this.confirmingId || this.reviewingId ||
        this.rides.some(ride => ride.otpState === 'loading' || ride.otpState === 'visible'))) return;
    if (!silent) {
      this.closeReview();
      this.loading = true;
      this.errorMessage = '';
      this.confirmingId = null;
      this.rides.forEach(ride => { ride.otp = undefined; ride.otpState = undefined; });
    }
    this.today = this.localDay(new Date());
    this.live.track(this.http.get<BookingResponse>(`${environment.apiUrl}/myrides/${encodeURIComponent(this.driverId)}`))
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: response => {
          this.loading = false;
          if (response?.result?.toLowerCase() === 'success' &&
              (Array.isArray(response.rides) || response.rideCount === 0)) {
            this.errorMessage = '';
            this.rides = (Array.isArray(response.rides) ? response.rides : []).filter(ride => ride && ride.bookingId != null)
              .map(ride => ({ ...ride, otp: undefined, otpState: undefined }));
            if (cancelledBookingId) {
              const booking = this.rides.find(ride => String(ride.bookingId) === cancelledBookingId);
              const cancelled = booking && ['CANCELLED', 'CANCELED'].includes(this.statusKey(booking));
              this.showNotice(cancelled ? 'Your ride has been cancelled.' :
                'Cancellation request processed. Check the refreshed booking status.',
                cancelled ? 'success' : 'info');
            }
          } else if (!silent) {
            this.rides = [];
            this.errorMessage = response?.message || 'Unable to load your bookings. Please try again.';
            if (cancelledBookingId) this.showNotice('Cancellation was requested, but the booking status could not be confirmed.', 'info');
          }
        },
        error: () => {
          this.loading = false;
          if (silent) return;
          this.rides = [];
          this.errorMessage = 'Unable to load your bookings. Check your connection and try again.';
          if (cancelledBookingId) this.showNotice('Cancellation was requested, but the booking status could not be confirmed.', 'info');
        }
      });
  }

  askCancel(ride: Booking): void {
    if (this.canManage(ride) && !this.cancellingId && !this.live.busy) {
      this.confirmingId = String(ride.bookingId);
    }
  }

  cancelRide(ride: Booking): void {
    const id = String(ride.bookingId);
    if (this.live.busy || this.confirmingId !== id || !this.canManage(ride) || this.cancellingId) return;
    this.cancellingId = id;
    this.confirmingId = null;
    this.notice = '';
    this.http.put<{ result?: string; success?: boolean; message?: string }>(
      `${environment.apiUrl}/cancelRide/${encodeURIComponent(id)}`, {}
    ).pipe(takeUntil(this.destroy$)).subscribe({
      next: response => {
        this.cancellingId = null;
        // Never assume a successful HTTP response means the booking was cancelled.
        if (response?.success === false || (response?.result &&
            response.result.toLowerCase() !== 'success')) {
          this.showNotice(response.message || 'Cancellation was not accepted. Please try again.', 'error');
          return;
        }
        this.showNotice('Refreshing your booking status…', 'info');
        this.refresh(id);
      },
      error: () => {
        this.cancellingId = null;
        this.showNotice('Could not cancel this booking. Please try again.', 'error');
      }
    });
  }

  toggleOtp(ride: Booking): void {
    if (this.live.busy || !this.canManage(ride) || ride.otpState === 'loading' || this.cancellingId) return;
    if (ride.otpState === 'visible') {
      ride.otp = undefined;
      ride.otpState = undefined;
      return;
    }
    ride.otpState = 'loading';
    this.http.get<{ otp?: string | number; result?: string }>(
      `${environment.apiUrl}/ride/get-otp`, { params: { bookingId: String(ride.bookingId) } }
    ).pipe(takeUntil(this.destroy$)).subscribe({
      next: response => {
        if (!this.rides.includes(ride) || !this.canManage(ride)) return;
        const otp = response?.otp;
        ride.otp = otp != null && String(otp).trim() ? String(otp) : undefined;
        ride.otpState = ride.otp ? 'visible' : 'unavailable';
      },
      error: () => {
        ride.otp = undefined;
        ride.otpState = 'error';
      }
    });
  }

  canReview(ride: Booking): boolean {
    return ride.reviewEligible === true && this.statusKey(ride) === 'COMPLETED' && !ride.review;
  }

  openReview(ride: Booking): void {
    if (this.live.busy || !this.canReview(ride) || this.reviewSaving) return;
    this.reviewingId = String(ride.bookingId);
    this.rating = 0;
    this.feedback = '';
    this.reviewError = '';
  }

  closeReview(): void {
    if (this.reviewSaving) return;
    this.reviewingId = null;
    this.rating = 0;
    this.feedback = '';
    this.reviewError = '';
  }

  submitReview(ride: Booking): void {
    if (this.reviewSaving || !this.canReview(ride) || this.reviewingId !== String(ride.bookingId)) return;
    if (!Number.isInteger(this.rating) || this.rating < 1 || this.rating > 5 || this.feedback.length > 500) {
      this.reviewError = 'Choose a rating from 1 to 5 and keep feedback within 500 characters.';
      return;
    }
    this.reviewSaving = true;
    this.reviewError = '';
    this.http.post<RideReview>(`${environment.apiUrl}/ratings`, {
      bookingId: Number(ride.bookingId), rating: this.rating, feedback: this.feedback.trim()
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: review => {
        this.reviewSaving = false;
        ride.review = review;
        this.closeReview();
        this.showNotice('Thank you! Your review has been saved.', 'success');
      },
      error: err => {
        this.reviewSaving = false;
        this.reviewError = err?.error?.message || 'Unable to save your review. Please try again.';
      }
    });
  }

  trackBooking(_index: number, ride: Booking): string | number { return ride.bookingId; }

  private showNotice(message: string, type: 'success' | 'info' | 'error'): void {
    this.notice = message;
    this.noticeType = type;
  }

  private localDay(date: Date): string {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-');
  }
}
