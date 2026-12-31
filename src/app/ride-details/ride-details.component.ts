import { PageRefresh, sameData } from '../page-refresh';

import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Subject, takeUntil } from 'rxjs';
import { BookingToastService } from '../booking-toast.component';

@Component({
  selector: 'app-ride-details',
  templateUrl: './ride-details.component.html',
  styleUrls: ['./ride-details.component.css']
})
export class RideDetailsComponent implements OnDestroy {



  rideId!: number;
  ride: any
  selectedPassengers: number = 1;
  errorMessage: string = '';
  loading: boolean = true;
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  constructor(private route: ActivatedRoute, private http: HttpClient, private router: Router,
    private toast: BookingToastService) {}

  ngOnInit(): void {

    this.rideId = +this.route.snapshot.paramMap.get('id')!;
    if (!Number.isSafeInteger(this.rideId) || this.rideId <= 0) { this.loading = false; this.errorMessage = 'Invalid ride.'; return; }
    this.getRideDetails();
    this.live.watch(this.destroy$, () => { if (!this.loading) this.getRideDetails(true); });
  }

  getRideDetails(silent = false) {
    if (this.live.busy || !Number.isSafeInteger(this.rideId) || this.rideId <= 0) return;

    const url = `${environment.apiUrl}/${this.rideId}`

    this.live.track(this.http.get<any>(url))
      .pipe(takeUntil(this.destroy$)).subscribe(
        (response) => {
          this.loading = false;
          if (!this.ride) this.errorMessage = '';
          this.ride = sameData(this.ride, response);
        },
        (error) => {
          this.loading = false;
          if (!silent) this.errorMessage = 'Unable to load this ride. Please return to search and try again.';

        }
      );
  }

  callRider() {
    if (this.ride?.phoneNumber) {
      window.open(`tel:${this.ride.phoneNumber}`);
    }
  }

  messageRider() {
    if (this.ride?.phoneNumber) {
      window.open(`sms:${this.ride.phoneNumber}`);
    }
  }

  bookRide() {

    if (!this.ride || this.loading || this.live.busy || this.ride.status !== 'ACTIVE') return;
    this.errorMessage = '';

    const passengerId = Number(localStorage.getItem('driverId')); 
    const rideDriverId = Number(this.ride.riderName.id);

    if (!localStorage.getItem('token') || !Number.isSafeInteger(passengerId) || passengerId <= 0) {
      this.router.navigate(['/login']);
      return;
    }
    if (passengerId === rideDriverId) {
      this.errorMessage = 'You cannot book your own published ride.';
      return;
    }

    if (!Number.isInteger(this.selectedPassengers) || this.selectedPassengers < 1 ||
        this.selectedPassengers > Number(this.ride.passengerLimit)) {
      this.errorMessage = 'Choose a passenger count within the available seats.';
      return;
    }
    const seatsBooked = this.selectedPassengers;
    const instant = this.ride.instantBooking === true;
    const url = `${environment.apiUrl}/${instant ? 'instantBook' : 'book'}?rideId=${this.rideId}&passengerId=${passengerId}&seatsBooked=${seatsBooked}`;
    this.loading = true;
    this.http.post<{ result: string; message?: string }>(url, {}).pipe(takeUntil(this.destroy$)).subscribe({
      next: res => {
        this.loading = false;
        if (res.result === 'Success') {
          this.toast.show(instant ? 'success' : 'info', instant ? 'Ride confirmed' : 'Booking request sent',
            instant ? 'Your seats are confirmed. Open My rides for your boarding code.'
              : 'Your request is awaiting driver approval. Check its status in My rides.');
          this.router.navigate(['/my-rides']);
        } else {
          this.toast.show('error', 'Booking unsuccessful', res.message || 'Please try again.');
        }
      },
      error: err => {
        this.loading = false;
        if (err.status !== 401) this.toast.show('error', 'Booking unsuccessful',
          err?.error?.message || 'Check your connection and try again.');
      }
    });
  }

  goHome() {
    this.router.navigate(['/home']);
  }

}
