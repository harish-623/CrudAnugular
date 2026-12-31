import { PageRefresh, sameData } from '../page-refresh';

import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil } from 'rxjs';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-view-ride-details',
  templateUrl: './view-ride-details.component.html',
  styleUrls: ['./view-ride-details.component.css']
})
export class ViewRideDetailsComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  rideId!: number;
  passengers: any[] = [];
  ride: any = {};

  driverId!: number;
  loading = true;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private router: Router
  ) { }



  ngOnInit() {
    this.rideId = Number(this.route.snapshot.paramMap.get('rideId'));
    const driverIdParam = Number(localStorage.getItem("driverId"));
    this.driverId = driverIdParam;
    if (!this.rideId || !this.driverId) { this.loading = false; this.errorMessage = 'Invalid ride or driver.'; return; }
    this.loadPassengerData();
    this.live.watch(this.destroy$, () => this.loadPassengerData(true));
  }

  loadPassengerData(silent = false) {
    if (this.live.busy || !this.rideId || !this.driverId) return;
    if (!silent) this.loading = true;

    // const url = `https://api.vyropool.info/vyro/ride/${this.rideId}/driver/${this.driverId}/passengers`;
    const url = `${environment.apiUrl}/ride/${this.rideId}/driver/${this.driverId}/passengers`;

    this.live.track(this.http.get(url)).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {

        this.passengers = sameData(this.passengers, res.passengers || []);
        this.loading = false;
      },
      error: (err) => {
        console.error("Error fetching passengers", err);
        this.loading = false;
      }
    });
  }
  goBack() {
    this.router.navigate(['/my-publish-rides']);
  }
}
