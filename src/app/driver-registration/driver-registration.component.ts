import { Component, EventEmitter, Output } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { Router } from '@angular/router';

@Component({
  selector: 'app-driver-registration',
  templateUrl: './driver-registration.component.html',
  styleUrls: ['./driver-registration.component.css']
})
export class DriverRegistrationComponent {

  @Output() success = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  loading = false;
  message = '';
  registrationFailed = false;
  submitted = false;
  document?: File;
  documentError = '';

  driverForm = this.fb.group({
    dlNumber: ['', [Validators.required, Validators.maxLength(40)]]
  });

  constructor(
    private fb: FormBuilder,
    private http: HttpClient,
    private router: Router
  ) { }

  ngOnInit(): void {
    if (!localStorage.getItem('token') || !(localStorage.getItem('driverId') || localStorage.getItem('id'))) {
      this.router.navigate(['/login']);
    }
  }
  chooseDocument(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.document = undefined;
    this.documentError = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
      this.documentError = 'Choose a JPEG or PNG image no larger than 5 MB.';
      input.value = '';
      return;
    }
    this.document = file;
  }

  submit(): void {
    if (this.driverForm.invalid || !this.document || this.loading || this.submitted) {
      return;
    }

    const userId = Number(localStorage.getItem('driverId') || localStorage.getItem('id'));

    if (!localStorage.getItem('token') || !Number.isSafeInteger(userId) || userId <= 0) {
      this.message = 'Invalid user session. Please login again.';
      this.registrationFailed = true;
      return;
    }

    const dlNumber = (this.driverForm.value.dlNumber || '').trim();
    if (!dlNumber) {
      this.registrationFailed = true;
      this.message = 'Enter a valid driving licence number.';
      return;
    }
    this.loading = true;
    this.registrationFailed = false;

    const payload = new FormData();
    payload.append('dlNumber', dlNumber);
    payload.append('document', this.document);

    this.registerDriver(payload).subscribe({
      next: () => {
        this.message = 'Licence submitted. Ride publishing will be available after approval. You can check your verification status from Publish ride.';
        this.loading = false;
        this.submitted = true;
        this.document = undefined;
        this.driverForm.reset();
        this.success.emit();
      },
      error: err => {
        this.message = typeof err.error?.message === 'string' ? err.error.message : err.status === 413 ? 'Image is too large.' : 'Registration failed. Try again.';
        this.registrationFailed = true;
        this.loading = false;
      }
    });
  }

  close(): void {
    this.closed.emit();
    this.router.navigate(['/publish-ride']);
  }

  private registerDriver(payload: FormData) {
    return this.http.post(
      `${environment.apiUrl}/driverprofile/register`,
      payload
    );
  }
}
