import { PageRefresh, sameData } from '../page-refresh';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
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
  @ViewChild('cancelDialog') cancelDialog?: ElementRef<HTMLDialogElement>;
  pendingCancellation: { rideId: number; fromLocation?: string; toLocation?: string; rideDate?: string; rideTime?: string } | null = null;
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();

  ngOnDestroy(): void {
    this.closeCancellation();
    this.destroy$.next();
    this.destroy$.complete();
  }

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
    this.live.watch(this.destroy$, () => {
      if (this.driverId && !this.loading && !this.pendingCancellation) this.fetchDriverRides(this.driverId, true);
    });
  }

  fetchDriverRides(driverId: number, silent = false): void {
    if (this.live.busy) return;
    const apiUrl = `${environment.apiUrl}/driver/${driverId}`;

    this.live.track(this.http.get<{ result: string; rideCount: number; rides: any[]; message: string }>(apiUrl)).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response: { result: string; rideCount: number; rides: any[]; message: string }) => {
        if (response.result === 'Success') {
          this.rideCount = response.rideCount || 0;

          if (response.rideCount > 0 && response.rides && response.rides.length > 0) {
            this.rides = sameData(this.rides, response.rides);

            this.noResultsMessage = '';
          } else {
            this.noResultsMessage = response.message || 'No rides found.';
            this.rides = [];
          }
        } else if (!silent) {
          this.noResultsMessage = 'No rides found';
        }

        this.loading = false;

      },
      error: (error) => {
        if (!silent) this.noResultsMessage = 'Error fetching driver rides.';
        this.loading = false;
      }
    });
  }


  viewDetails(rideId: number) {
    // this.router.navigate(['/view-details',]);
    this.router.navigate(['/view-details', rideId]);
  }

  cancelRide(rideId: number): void {
    if (this.loading || this.live.busy || this.pendingCancellation || !this.cancelDialog) return;
    const ride = this.rides.find(item => item.rideId === rideId && item.status === 'ACTIVE');
    if (!ride) return;
    this.pendingCancellation = ride;
    // An in-page HTML dialog uses our own design, traps keyboard focus and
    // appears above the fixed header and floating support controls.
    this.cancelDialog.nativeElement.showModal();
  }

  closeCancellation(): void {
    this.pendingCancellation = null;
    if (this.cancelDialog?.nativeElement.open) this.cancelDialog.nativeElement.close();
  }

  cancelWithEscape(event: Event): void {
    event.preventDefault();
    this.closeCancellation();
  }

  onDialogClosed(): void {
    if (!this.cancelDialog?.nativeElement.open) this.pendingCancellation = null;
  }

  confirmCancellation(): void {
    const rideId = this.pendingCancellation?.rideId;
    if (!rideId || this.loading || this.live.busy || !this.cancelDialog?.nativeElement.open) return;
    this.closeCancellation();
    if (!this.rides.some(ride => ride.rideId === rideId && ride.status === 'ACTIVE')) {
      this.toast.show('error', 'Unable to cancel ride', 'This ride is no longer scheduled. Refresh to see its latest status.');
      return;
    }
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
