import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { Subject, takeUntil } from 'rxjs';
import { BookingToastService } from '../booking-toast.component';

@Component({
  selector: 'app-driver-publish-rides',
  templateUrl: './driver-publish-rides.component.html',
  styleUrls: ['./driver-publish-rides.component.css']
})
export class DriverPublishRidesComponent implements OnDestroy {

  user: any = {};
  rides: any[] = [];
  noResultsMessage: string = '';
  loading: boolean = true;
  driverId!: number;

  rideCount: number = 0;
  private readonly destroy$ = new Subject<void>();
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  constructor(private route: ActivatedRoute, private http: HttpClient, private router: Router,
    private toast: BookingToastService) {}

  ngOnInit(): void {
    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe(params => {
      const driverIdParam = localStorage.getItem("driverId")
      if (driverIdParam) {
        this.driverId = +driverIdParam;
        this.fetchDriverRides(this.driverId);

      } else {
        this.noResultsMessage = 'No Publish Rides provided.';
        this.loading = false;
      }
    });
  }

  fetchDriverRides(driverId: number): void {
    const apiUrl = `${environment.apiUrl}/driver/${driverId}`;

    this.http.get<{ result: string; rideCount: number; rides: any[]; message: string }>(apiUrl).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response: { result: string; rideCount: number; rides: any[]; message: string }) => {
        if (response.result === 'Success') {
          this.rideCount = response.rideCount || 0;

          if (response.rideCount > 0 && response.rides && response.rides.length > 0) {
            this.rides = response.rides;

            this.noResultsMessage = '';
          } else {
            this.noResultsMessage = response.message || 'No rides found.';
            this.rides = [];
          }
        } else {
          this.noResultsMessage = 'No rides found';
        }

        this.loading = false;

      },
      error: (error) => {
        this.noResultsMessage = 'Error fetching driver rides.';
        this.loading = false;
      }
    });
  }


  viewDetails(rideId: number) {
    // this.router.navigate(['/view-details',]);
    this.router.navigate(['/view-details', rideId]);
  }

  cancelRide(rideId: number): void {
    if (this.loading || !confirm('Cancel this published ride? Associated bookings will also be cancelled.')) return;
    this.loading = true;
    this.http.put(`${environment.apiUrl}/cancel/${rideId}/driver/${this.driverId}`, {}, { responseType: 'text' })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: () => {
          this.toast.show('success', 'Published ride cancelled', 'The ride and its associated active bookings have been cancelled.');
          this.fetchDriverRides(this.driverId);
        },
        error: err => {
          this.loading = false;
          if (err.status !== 401) this.toast.show('error', 'Unable to cancel ride', 'Refresh your rides and try again.');
        }
      });
  }

  startRide(rideId: number) {
    this.router.navigate(['/start-ride', rideId]);
  }

  goHome() {
    this.router.navigate(['/home']);
  }

}
