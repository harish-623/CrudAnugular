import { PageRefresh } from '../page-refresh';
import { PlaceCoordinates, routeCoordinates } from '../place-picker.component';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { BookingToastService } from '../booking-toast.component';
import { environment } from 'src/environments/environment';

export interface FareEstimate {
  distanceKm: number;
  suggestedFare: number;
  ratePerKm: number;
  durationMinutes: number | null;
  source: 'ROAD' | 'STRAIGHT_LINE';
  provider: string;
}

type DriverApplicationStatus = 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';

type EligibilityState = 'checking' | 'eligible' | 'verification-required' | 'sign-in' | 'error';

@Component({
  selector: 'app-publish-ride',
  templateUrl: './publish-ride.component.html',
  styleUrls: ['./publish-ride.component.css']
})
export class PublishRideComponent implements OnInit, OnDestroy {
  fromCoordinates: PlaceCoordinates | null = null;
  toCoordinates: PlaceCoordinates | null = null;
  leavingFrom = '';
  goingTo = '';
  date = '';
  time = '';
  passengerLimit = 1;
  carType = '';
  amount: number | null = null;
  fareEstimate: FareEstimate | null = null;
  estimatingFare = false;
  fareEstimateError = '';
  private fareEdited = false;
  private fareRequest?: Subscription;
  contactNumber = '';
  instantBooking = false;

  eligibility: EligibilityState = 'checking';
  applicationStatus?: DriverApplicationStatus;
  hasDocument = false;
  rejectionReason?: string;
  loading = false;
  today = '';
  successMessage: string | null = null;
  errorMessage: string | null = null;
  readonly seatOptions = [1, 2, 3, 4, 5, 6, 7];

  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  ngOnDestroy(): void { this.fareRequest?.unsubscribe(); this.destroy$.next(); this.destroy$.complete(); }

  constructor(private http: HttpClient, private toast: BookingToastService) {}

  ngOnInit(): void {
    // The service uses India Standard Time for ride departures.
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const part = (type: string) => parts.find(p => p.type === type)?.value;
    this.today = part('year') + '-' + part('month') + '-' + part('day');
    this.checkEligibility();
    this.live.watch(this.destroy$, () => { if (!this.loading && !this.successMessage) this.checkEligibility(true); });
  }

  private get sessionUserId(): number | null {
    const id = Number(localStorage.getItem('driverId') || localStorage.getItem('id'));
    return localStorage.getItem('token') && Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  checkEligibility(silent = false): void {
    if (this.live.busy) return;
    const id = this.sessionUserId;
    if (id === null) {
      this.eligibility = 'sign-in';
      return;
    }
    if (!silent) { this.eligibility = 'checking'; this.errorMessage = null; }
    this.live.track(this.http.get<{ eligible: boolean; status?: DriverApplicationStatus; hasDocument?: boolean; rejectionReason?: string | null }>(`${environment.apiUrl}/eligible/${id}`)).pipe(takeUntil(this.destroy$)).subscribe({
      next: result => {
        this.applicationStatus = result.status;
        this.hasDocument = result.hasDocument === true;
        this.rejectionReason = result.rejectionReason || undefined;
        this.eligibility = result.eligible === true ? 'eligible' : 'verification-required';
      },
      error: (err: HttpErrorResponse) => {
        if (silent && err.status !== 401) return;
        this.eligibility = err.status === 401 ? 'sign-in' : 'error';
        if (err.status !== 401) this.errorMessage = 'Unable to check driver verification. Please try again.';
      }
    });
  }

  setCoordinates(side: 'from' | 'to', coordinates: PlaceCoordinates | null): void {
    if (side === 'from') this.fromCoordinates = coordinates;
    else this.toCoordinates = coordinates;
    this.refreshFareSuggestion();
  }

  refreshFareSuggestion(): void {
    this.fareRequest?.unsubscribe();
    this.fareEstimate = null;
    this.fareEstimateError = '';
    this.estimatingFare = false;
    if (!this.fareEdited) this.amount = null;
    if (!this.fromCoordinates || !this.toCoordinates) return;
    this.estimatingFare = true;
    this.fareRequest = this.http.post<FareEstimate>(environment.apiUrl + '/places/estimate',
      routeCoordinates(this.fromCoordinates, this.toCoordinates)).pipe(takeUntil(this.destroy$)).subscribe({
      next: result => {
        this.estimatingFare = false;
        if (!result || !Number.isFinite(result.distanceKm) || result.distanceKm < 0 ||
            !Number.isFinite(result.suggestedFare) || result.suggestedFare < 1 ||
            !['ROAD', 'STRAIGHT_LINE'].includes(result.source)) {
          this.fareEstimateError = 'Could not calculate distance. Enter your fare manually.';
          return;
        }
        this.fareEstimate = result;
        // Auto-fill an untouched fare, but never overwrite a driver's own entry.
        if (!this.fareEdited) this.amount = result.suggestedFare;
      },
      error: () => {
        this.estimatingFare = false;
        this.fareEstimateError = 'Distance estimate unavailable. Retry or enter your fare manually.';
      }
    });
  }

  changeFare(value: number | null): void {
    this.amount = value;
    this.fareEdited = true;
  }

  useSuggestedFare(): void {
    if (this.fareEstimate) {
      this.amount = this.fareEstimate.suggestedFare;
      this.fareEdited = false;
    }
  }

  publishRide(): void {
    if (this.loading || this.live.busy || this.successMessage || this.eligibility !== 'eligible') return;
    const id = this.sessionUserId;
    if (id === null) {
      this.eligibility = 'sign-in';
      return;
    }
    this.errorMessage = null;
    if (!this.leavingFrom.trim() || !this.goingTo.trim() || !this.date || !this.time || !this.carType.trim()) {
      this.errorMessage = 'Please fill in all required ride details.';
      return;
    }
    if (this.leavingFrom.trim().toLowerCase() === this.goingTo.trim().toLowerCase()) {
      this.errorMessage = 'Choose different departure and destination locations.';
      return;
    }
    const departure = new Date(`${this.date}T${this.time}+05:30`).getTime();
    if (!Number.isFinite(departure) || departure <= Date.now()) {
      this.errorMessage = 'Choose a future departure date and time (IST).';
      return;
    }
    if (!this.seatOptions.includes(this.passengerLimit) || this.amount === null ||
        !Number.isFinite(this.amount) || this.amount < 0) {
      this.errorMessage = 'Choose 1–7 available passenger seats and enter a valid fare.';
      return;
    }
    if (this.contactNumber && !/^[0-9]{10}$/.test(this.contactNumber.trim())) {
      this.errorMessage = 'Enter a 10-digit contact number, or leave it blank.';
      return;
    }

    const payload = {
      ...routeCoordinates(this.fromCoordinates, this.toCoordinates),
      fromLocation: this.leavingFrom.trim(),
      toLocation: this.goingTo.trim(),
      rideDate: this.date,
      rideTime: this.time,
      passengerLimit: this.passengerLimit,
      amount: this.amount,
      carType: this.carType.trim(),
      phoneNumber: this.contactNumber.trim(),
      instantBooking: this.instantBooking
    };
    this.loading = true;
    this.http.post(`${environment.apiUrl}/publish/${id}`, payload).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.loading = false;
        this.toast.show('success', 'Ride published', 'Your ride is now visible to passengers.');
        this.successMessage = `Ride published! ${this.passengerLimit} ${this.passengerLimit === 1 ? 'seat is' : 'seats are'} now available for passengers to ${this.instantBooking ? 'book' : 'request'}.`;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        if (err.status === 403) {
          this.eligibility = 'verification-required';
          this.errorMessage = 'Driver licence verification is required before publishing.';
        } else if (err.status === 401) {
          this.eligibility = 'sign-in';
        } else {
          this.errorMessage = err.error?.message || 'We couldn’t publish your ride. Please try again.';
        }
      }
    });
  }

  clearForm(): void {
    this.fareRequest?.unsubscribe();
    this.fromCoordinates = null;
    this.toCoordinates = null;
    this.fareEstimate = null;
    this.estimatingFare = false;
    this.fareEstimateError = '';
    this.fareEdited = false;
    this.leavingFrom = '';
    this.goingTo = '';
    this.date = '';
    this.time = '';
    this.passengerLimit = 1;
    this.carType = '';
    this.amount = null;
    this.contactNumber = '';
    this.instantBooking = false;
    this.successMessage = null;
    this.errorMessage = null;
    this.checkEligibility();
  }
}
