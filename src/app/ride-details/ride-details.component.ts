
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Location } from '@angular/common';
import { AuthService } from '../auth.service';
import { Router } from '@angular/router';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-ride-details',
  templateUrl: './ride-details.component.html',
  styleUrls: ['./ride-details.component.css']
})
export class RideDetailsComponent {



  rideId!: number;
  ride: any
  selectedPassengers: number = 1;
  errorMessage: string = '';
  loading: boolean = true;
  showToast = false;
  toastMessage = '';
  toastType: 'success' | 'error' = 'success';

  constructor(private route: ActivatedRoute, private http: HttpClient, private authService: AuthService, private router: Router) { }

  ngOnInit(): void {

    this.rideId = +this.route.snapshot.paramMap.get('id')!;
    console.log(this.rideId)
    this.getRideDetails();
  }

  getRideDetails() {

    const url = `${environment.apiUrl}/${this.rideId}`

    this.http.get<any>(url)
      .subscribe(
        (response) => {
          this.loading = false;
          this.ride = response;
          console.log('Ride Details:', this.ride);
        },
        (error) => {
          this.loading = false;
          this.errorMessage = 'Unable to load this ride. Please return to search and try again.';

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

 showPopup(message: string, type: 'success' | 'error') {
  this.toastMessage = message;
  this.toastType = type;
  this.showToast = true;

  setTimeout(() => {
    this.showToast = false;
  }, 2500);
}

closePopup() {
  this.showToast = false;
}


  

  bookRide() {

    if (!this.ride || this.loading) return;
    this.errorMessage = '';

    const passengerId = Number(localStorage.getItem('driverId')); 
    const rideDriverId = Number(this.ride.riderName.id);

    if (!localStorage.getItem('token') || !Number.isSafeInteger(passengerId) || passengerId <= 0) {
      this.router.navigate(['/login']);
      return;
    }
    if (passengerId === rideDriverId) {
      alert("🚫 Driver can't book their own ride!");

      return; 
    }

    if (!Number.isInteger(this.selectedPassengers) || this.selectedPassengers < 1 ||
        this.selectedPassengers > Number(this.ride.passengerLimit)) {
      this.errorMessage = 'Choose a passenger count within the available seats.';
      return;
    }
    const rideId = this.rideId; 
    // console.log(rideId)
    const seatsBooked = this.selectedPassengers;
    // console.log(seatsBooked)
    // const url = `${environment.apiUrl}/book?rideId=${rideId}&passengerId=${passengerId}&seatsBooked=${seatsBooked}`

    const url = this.ride.instantBooking
    ? `${environment.apiUrl}/instantBook?rideId=${rideId}&passengerId=${passengerId}&seatsBooked=${seatsBooked}`
    :   `${environment.apiUrl}/book?rideId=${rideId}&passengerId=${passengerId}&seatsBooked=${seatsBooked}`;
    this.loading = true;
    this.http.post(url, {}).subscribe({
      next: (res: any) => {
        // console.log(res)
        if (res.result === 'Success') {
          // console.log('🎉', res.message);
          this.loading = false;
          
          // this.showPopup('Ride booked successfully!', 'success');
          // alert("Ride Request Sent to user , Please wait for confirmation")
          if (this.ride.instantBooking) {
  alert("✅ Ride booked instantly! Your seat is confirmed.");
} else {
  alert("⏳ Ride request sent to the driver. Please wait for confirmation.");
}

          this.router.navigate(['/home']);
        } else {
          // console.log(res.result)
          alert(res.message)
          this.errorMessage = res.message || 'Booking failed. Please try again.';

        }
        this.loading = false;
      },
      error: (err) => {
        console.error('Error booking ride:', err);
        this.errorMessage = err?.error?.message || 'Failed to book the ride. Please try again.';
        this.loading = false;
      }
    });
  }

  goHome() {
    this.router.navigate(['/home']);
  }

}
