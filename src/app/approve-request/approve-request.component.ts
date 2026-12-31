import { PageRefresh, sameData } from '../page-refresh';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subject, takeUntil } from 'rxjs';
import { environment } from '../../environments/environment';
import { BookingToastService } from '../booking-toast.component';

interface BookingRequest {
  bookingId: number;
  id: number; // Ride ID, not driver ID.
  passengerID: number;
  passengerName: string;
  passengerEmail?: string;
  from: string;
  to: string;
  date: string;
  time: string;
  seatsBooked: number;
  status: string;
}
interface PendingResponse { success: boolean; rides?: BookingRequest[]; message?: string; }
interface DecisionResponse { result: string; message?: string; }

@Component({
  selector: 'app-approve-request',
  templateUrl: './approve-request.component.html',
  styleUrls: ['./approve-request.component.css']
})
export class ApproveRequestComponent implements OnInit, OnDestroy {
  loading = false;
  driverId = 0;
  pendingRequests: BookingRequest[] = [];
  noResultsMessage = '';
  loadError = '';
  workingId: number | null = null;
  workingAction: 'approve' | 'reject' | null = null;
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();

  constructor(private http: HttpClient, private toast: BookingToastService) {}

  ngOnInit(): void {
    this.driverId = Number(localStorage.getItem('driverId'));
    if (!Number.isSafeInteger(this.driverId) || this.driverId <= 0 || !localStorage.getItem('token')) {
      this.loadError = 'Sign in to view booking requests.';
      return;
    }
    this.fetchPendingRequests();
    this.live.watch(this.destroy$, () => this.fetchPendingRequests(true));
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  fetchPendingRequests(silent = false): void {
    if (!this.driverId || this.loading || this.live.busy || this.workingId !== null) return;
    if (!silent) { this.loading = true; this.loadError = ''; }
    this.live.track(this.http.get<PendingResponse>(`${environment.apiUrl}/${this.driverId}/pending-bookings`))
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: response => {
          this.loading = false;
          if (response.success && Array.isArray(response.rides)) {
            this.loadError = '';
            this.pendingRequests = sameData(this.pendingRequests, response.rides);
            this.noResultsMessage = this.pendingRequests.length ? '' : 'New booking requests will show up here.';
          } else if (!silent) {
            this.loadError = response.message || 'Unable to load booking requests. Please try again.';
          }
        },
        error: () => { this.loading = false; if (!silent) this.loadError = 'Unable to load booking requests. Please try again.'; }
      });
  }

  approveRequest(request: BookingRequest): void { this.decide(request, 'approve'); }
  rejectRequest(request: BookingRequest): void { this.decide(request, 'reject'); }

  private decide(request: BookingRequest, action: 'approve' | 'reject'): void {
    if (this.loading || this.live.busy || this.loadError || this.workingId !== null || request.status.toUpperCase() !== 'PENDING') return;
    if (![request.id, request.bookingId, request.passengerID, request.seatsBooked].every(value => Number.isSafeInteger(value) && value > 0)) {
      this.toast.show('error', 'Invalid booking request', 'Refresh your requests and try again.');
      return;
    }
    // Both operations use the requested passenger ID and ride ID, never the signed-in driver ID.
    let params = new HttpParams().set('rideId', request.id).set('passengerId', request.passengerID);
    if (action === 'approve') params = params.set('seatsBooked', request.seatsBooked);
    this.workingId = request.bookingId;
    this.workingAction = action;
    this.http.post<DecisionResponse>(`${environment.apiUrl}/${action}-ride/${request.bookingId}`, null, { params })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: response => {
          this.workingId = null;
          this.workingAction = null;
          if (response.result === 'Success') {
            this.pendingRequests = this.pendingRequests.filter(item => item.bookingId !== request.bookingId);
            const name = request.passengerName || 'The passenger';
            this.toast.show(action === 'approve' ? 'success' : 'info',
              action === 'approve' ? 'Booking request approved' : 'Booking request declined',
              action === 'approve'
                ? `${name} has ${request.seatsBooked} confirmed ${request.seatsBooked === 1 ? 'seat' : 'seats'} on your ride.`
                : `${name}'s request was declined. No seats were reserved.`);
            this.fetchPendingRequests();
          } else {
            this.toast.show('error', action === 'approve' ? 'Approval unsuccessful' : 'Could not decline request',
              response.message || 'Please refresh and try again.');
          }
        },
        error: err => {
          this.workingId = null;
          this.workingAction = null;
          if (err.status !== 401) this.toast.show('error', action === 'approve' ? 'Approval unsuccessful' : 'Could not decline request',
            err?.error?.message || 'Check your connection and refresh before trying again.');
        }
      });
  }
}
