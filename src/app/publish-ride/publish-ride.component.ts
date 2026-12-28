import { Component, OnInit } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { environment } from 'src/environments/environment';

type DriverApplicationStatus = 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';

type EligibilityState = 'checking' | 'eligible' | 'verification-required' | 'sign-in' | 'error';

@Component({
  selector: 'app-publish-ride',
  templateUrl: './publish-ride.component.html',
  styleUrls: ['./publish-ride.component.css']
})
export class PublishRideComponent implements OnInit {
  leavingFrom = '';
  goingTo = '';
  date = '';
  time = '';
  passengerLimit = 1;
  carType = '';
  amount: number | null = null;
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
  readonly placesList = [
    'Hyderabad',
    'Bangalore',
    'Gachibowli,Hyderabad',
    'Secunderabad,Hyderabad',
    'KukataPally,Hyderabad',
    'HitechCity,Hyderabad',
    'Shamshabad,Hyderabad',
    'Aramghar,Hyderabad',
    'Bellary Chowrastha,Kurnool',
    'Kurnool Bus stand, Kurnool',
    'MGBS,Hyderabad',
    'C-Camp ,Kurnool',
    'Manikonda, Hyderabad',
    'Marathalli, Bangalore',
    'Whitefield, Bangalore',
    'Electronic City, Bangalore',
    'Indiranagar, Bangalore',
    'Koramangala, Bangalore',
    'MG Road, Bangalore',
    'Hebbal, Bangalore',
    'Rajajinagar, Bangalore',
    'Yellahanka, Bangalore',
    'Anathapuram,Andhrapradesh',
    'Rayachoti,Andhrapradesh',
    'Kadapa,Andhrapradesh'
  ];

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    // The service uses India Standard Time for ride departures.
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const part = (type: string) => parts.find(p => p.type === type)?.value;
    this.today = part('year') + '-' + part('month') + '-' + part('day');
    this.checkEligibility();
  }

  private get sessionUserId(): number | null {
    const id = Number(localStorage.getItem('driverId') || localStorage.getItem('id'));
    return localStorage.getItem('token') && Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  checkEligibility(): void {
    const id = this.sessionUserId;
    if (id === null) {
      this.eligibility = 'sign-in';
      return;
    }
    this.eligibility = 'checking';
    this.errorMessage = null;
    this.http.get<{ eligible: boolean; status?: DriverApplicationStatus; hasDocument?: boolean; rejectionReason?: string | null }>(`${environment.apiUrl}/eligible/${id}`).subscribe({
      next: result => {
        this.applicationStatus = result.status;
        this.hasDocument = result.hasDocument === true;
        this.rejectionReason = result.rejectionReason || undefined;
        this.eligibility = result.eligible === true ? 'eligible' : 'verification-required';
      },
      error: (err: HttpErrorResponse) => {
        this.eligibility = err.status === 401 ? 'sign-in' : 'error';
        if (err.status !== 401) this.errorMessage = 'Unable to check driver verification. Please try again.';
      }
    });
  }

  publishRide(): void {
    if (this.loading || this.successMessage || this.eligibility !== 'eligible') return;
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
    this.http.post(`${environment.apiUrl}/publish/${id}`, payload).subscribe({
      next: () => {
        this.loading = false;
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
