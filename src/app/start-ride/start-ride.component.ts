import { PageRefresh, sameData } from '../page-refresh';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil } from 'rxjs';
import { environment } from '../../environments/environment';

interface Passenger {
  bookingId: number;
  name: string;
  seatsBooked: number;
  status: string;
  otpVerified: boolean;
  otp?: string;
  error?: string;
}

interface Trip {
  rideId: number;
  fromLocation: string;
  toLocation: string;
  rideDate: string;
  rideTime: string;
  status: string;
  canStart: boolean;
  canComplete: boolean;
  startedAt?: string;
  completedAt?: string;
  passengers: Passenger[];
}

interface ActionResult { result: string; message?: string; trip?: Trip; }

@Component({
  selector: 'app-start-ride',
  templateUrl: './start-ride.component.html',
  styleUrls: ['./start-ride.component.css']
})
export class StartRideComponent implements OnInit, OnDestroy {
  rideId = 0;
  trip?: Trip;
  loading = true;
  errorMessage = '';
  notice = '';
  working = false;
  verifyingId: number | null = null;
  acknowledgeUnboarded = false;
  confirmComplete = false;
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();

  constructor(private route: ActivatedRoute, private http: HttpClient, private router: Router) {}

  ngOnInit(): void {
    this.rideId = Number(this.route.snapshot.paramMap.get('rideId'));
    if (!Number.isSafeInteger(this.rideId) || this.rideId <= 0) {
      this.loading = false;
      this.errorMessage = 'Invalid ride.';
      return;
    }
    this.refresh();
    this.live.watch(this.destroy$, () => this.refresh(true));
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  get boarded(): Passenger[] { return (this.trip?.passengers || []).filter(p => ['BOOKED', 'COMPLETED'].includes(p.status.toUpperCase()) && p.otpVerified); }
  get boardedSeats(): number { return this.boarded.reduce((sum, p) => sum + p.seatsBooked, 0); }
  get waiting(): Passenger[] { return (this.trip?.passengers || []).filter(p => (p.status.toUpperCase() === 'BOOKED' && !p.otpVerified) || p.status.toUpperCase() === 'PENDING'); }
  get needsAcknowledgement(): boolean { return this.waiting.length > 0 || this.boarded.length === 0; }
  get statusLabel(): string {
    const labels: Record<string, string> = { ACTIVE: 'Scheduled', ONGOING: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };
    return labels[this.trip?.status || ''] || this.trip?.status || '';
  }

  refresh(silent = false): void {
    if (this.working || this.verifyingId !== null || this.live.busy) return;
    if (silent && (this.loading || this.acknowledgeUnboarded || this.confirmComplete ||
        this.trip?.passengers.some(p => !!p.otp))) return;
    if (!silent) {
      this.loading = true;
      this.errorMessage = '';
      this.acknowledgeUnboarded = false;
      this.confirmComplete = false;
    }
    this.live.track(this.http.get<Trip>(`${environment.apiUrl}/ride/${this.rideId}/trip`))
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: trip => {
          this.loading = false;
          if (silent && (this.acknowledgeUnboarded || this.confirmComplete || this.trip?.passengers.some(p => !!p.otp))) return;
          if (!this.trip || !silent) this.errorMessage = '';
          this.trip = sameData(this.trip, trip);
        },
        error: err => { this.loading = false; if (silent) return; this.trip = undefined; this.errorMessage = err?.error?.message || 'Unable to load your trip.'; }
      });
  }

  verify(passenger: Passenger): void {
    if (this.live.busy || !this.trip?.canStart || passenger.status.toUpperCase() !== 'BOOKED' || passenger.otpVerified || this.verifyingId !== null || this.working) return;
    if (!/^[0-9]{4}$/.test(passenger.otp || '')) { passenger.error = 'Enter the four-digit boarding code.'; return; }
    this.verifyingId = passenger.bookingId;
    passenger.error = '';
    const otp = passenger.otp;
    passenger.otp = '';
    this.http.post<ActionResult>(`${environment.apiUrl}/ride/verify-otp`, { bookingId: passenger.bookingId, otp })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: response => {
          this.verifyingId = null;
          if (response.result === 'Success') {
            passenger.otpVerified = true;
            this.notice = 'Passenger boarding verified.';
            this.acknowledgeUnboarded = false;
          } else passenger.error = response.message || 'Unable to verify the code.';
        },
        error: err => { this.verifyingId = null; passenger.error = err?.error?.message || 'Unable to verify the code. Refresh to check boarding status.'; }
      });
  }

  startTrip(): void {
    if (!this.trip?.canStart || (this.needsAcknowledgement && !this.acknowledgeUnboarded)) return;
    this.mutate('start', { acknowledgeUnboarded: this.acknowledgeUnboarded });
  }

  completeTrip(): void {
    if (!this.trip?.canComplete || !this.confirmComplete) return;
    this.mutate('complete', {});
  }

  private mutate(action: 'start' | 'complete', body: object): void {
    if (this.working || this.verifyingId !== null || this.loading || this.live.busy) return;
    this.working = true;
    this.errorMessage = '';
    this.notice = '';
    this.http.post<ActionResult>(`${environment.apiUrl}/ride/${this.rideId}/${action}`, body)
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: result => {
          this.working = false;
          if (result.result === 'Success' && result.trip) {
            this.trip = result.trip;
            this.notice = result.message || 'Trip updated.';
            this.confirmComplete = false;
            this.acknowledgeUnboarded = false;
          } else this.errorMessage = result.message || 'Trip could not be updated. Refresh and try again.';
        },
        error: err => { this.working = false; this.errorMessage = err?.error?.message || 'Trip update failed. Refresh to check its current status.'; }
      });
  }

  passengerLabel(p: Passenger): string {
    if (p.status.toUpperCase() === 'EXPIRED') return 'Not boarded / expired';
    if (p.status.toUpperCase() === 'COMPLETED') return 'Completed';
    if (p.status.toUpperCase() === 'BOOKED') return p.otpVerified ? 'Boarded' : 'Awaiting boarding';
    return p.status;
  }

  goBack(): void { this.router.navigate(['/my-publish-rides']); }
}
