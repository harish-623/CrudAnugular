import { PlaceCoordinates, routeCoordinates } from '../place-picker.component';
import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-homepage',
  templateUrl: './homepage.component.html',
  styleUrls: ['./homepage.component.css']
})
export class HomepageComponent {






  fromCoordinates: PlaceCoordinates | null = null;
  toCoordinates: PlaceCoordinates | null = null;
  flexibleRoute = true;
  leavingFrom: string = '';
  goingTo: string = '';
  date: string = '';
  passengers: number = 1;
  maxFare: number | null = null;
  earliestDeparture = '';
  latestDeparture = '';
  vehicle = '';
  minDriverRating: number | null = null;
  get hasFilters(): boolean {
    return this.maxFare !== null || !!this.earliestDeparture || !!this.latestDeparture ||
      !!this.vehicle.trim() || this.minDriverRating !== null;
  }

  resetFilters(): void {
    this.maxFare = null;
    this.earliestDeparture = '';
    this.latestDeparture = '';
    this.vehicle = '';
    this.minDriverRating = null;
  }
  noResultsMessage: string = '';
  showToast = false;
  toastMessage = '';
  toastType: 'success' | 'error' = 'success';
  username = ''
  driverId = ''

  searchResults: any[] = []; // To store results from backend

  loading: boolean = true;
  imageUrl: string = '';
  isLoggedIn = false;
  // Read the current session, not a stale role/visibility snapshot after sign out.
  get canPublishRide(): boolean {
    return !!localStorage.getItem('token') && localStorage.getItem('role') !== 'ADMIN';
  }
  today!: string;

  constructor(private http: HttpClient, private router: Router) {}

  ngOnInit() {
    const now = new Date();
    this.today = now.toISOString().split('T')[0];
    this.username = localStorage.getItem('username') || '';
    this.driverId = localStorage.getItem('driverId') || '';
    this.isLoggedIn = !!localStorage.getItem('token');
    this.loading = false;
    if (this.isLoggedIn && this.driverId) this.loadUserImage();
  }

  loadUserImage() {
    const userId = localStorage.getItem("driverId")

    const imgApi = `${environment.apiUrl}/user/${userId}/profile-image-base64`
    this.http.get(imgApi, { responseType: 'text' }).subscribe({
      next: (dataUri) => {
        if (dataUri && dataUri.startsWith("data")) {
          this.imageUrl = dataUri;

        } else {
          this.imageUrl = 'assets/default-user.jpg'; // fallback
        }
      },
      error: (err) => {
        console.error("Image fetch error:", err);
        this.imageUrl = 'assets/default-user.jpg';
      }
    });
  }

  //   goToPublishRide() {
  //   this.router.navigate(['/publish-ride']); // Replace with your route path
  // }

  showErrorAndRedirect(message: string) {
    this.toastMessage = message;
    this.toastType = 'error';
    this.showToast = true;

    setTimeout(() => {
      this.showToast = false;
      // this.router.navigate(['/login']); // 🔥 redirect
    }, 2500);
  }

  closeAlert() {
    this.showToast = false;
  }


  searchRides() {
    // Build the payload to send to backend

    const token = localStorage.getItem('token');

    if (!token) {
      this.showErrorAndRedirect('Please login to search and book rides.');
      return;
    }
    if (!this.leavingFrom.trim() || !this.goingTo.trim() || !this.date) {
      this.showErrorAndRedirect('Enter both locations and a travel date.');
      return;
    }
    if ((this.maxFare !== null && (!Number.isFinite(this.maxFare) || this.maxFare < 0 || this.maxFare > 1000000)) ||
        (this.earliestDeparture && this.latestDeparture && this.earliestDeparture > this.latestDeparture)) {
      this.showErrorAndRedirect('Enter a valid maximum fare and same-day departure window.');
      return;
    }
    this.loading = true;
    this.noResultsMessage = '';
    const payload = {
      ...routeCoordinates(this.fromCoordinates, this.toCoordinates),
      ...(this.fromCoordinates && this.toCoordinates && this.flexibleRoute ? { flexibleRoute: true } : {}),
      leavingFrom: this.leavingFrom.trim(),
      goingTo: this.goingTo.trim(),
      date: this.date,
      passengers: this.passengers,
      ...(this.maxFare !== null ? { maxFare: this.maxFare } : {}),
      ...(this.earliestDeparture ? { earliestDeparture: this.earliestDeparture } : {}),
      ...(this.latestDeparture ? { latestDeparture: this.latestDeparture } : {}),
      ...(this.vehicle.trim() ? { vehicle: this.vehicle.trim() } : {}),
      ...(this.minDriverRating !== null ? { minDriverRating: this.minDriverRating } : {})
    };

    const apiUrl = `${environment.apiUrl}/search`

    this.http.post<any[]>(apiUrl, payload)
      .subscribe(
        (results) => {


          if (Array.isArray(results) && results.length > 0) {
            this.searchResults = results;
            this.noResultsMessage = '';

          } else {
            this.searchResults = [];
            this.noResultsMessage = this.hasFilters ? 'No rides match these filters. Try clearing a filter or choosing a different date.' : 'No rides found';

          }
          this.loading = false;
        },
        (error) => {
          console.error('Ride search failed:', error.status);
          this.searchResults = [];
          this.noResultsMessage = 'We could not load rides right now. Please try again in a moment.';
          this.loading = false;
        }
      );
  }

  viewRideDetails(rideId: number) {
    // Pass the ride ID in the route
    this.router.navigate(['/ride', rideId]);

  }


  showProfile = false;
  userName = localStorage.getItem('username') || '';


  goToProfile() {

    this.router.navigate(['/profile'], { queryParams: { username: this.userName } });
  }

  goToMyRides() {

    this.router.navigate(['/my-rides'], { queryParams: { driverId: this.driverId } });
  }

  goToMyPublishRides() {

    this.router.navigate(['/my-publish-rides'], { queryParams: { driverId: this.driverId } })
  }

  goToPublishRide() {
    this.router.navigate(['/publish-ride']);
  }

  logout() {
    localStorage.clear();
    this.isLoggedIn = false;
    this.router.navigate(['/login']);


  }

  goToLogin() {
    this.router.navigate(['/login']);
  }


}
