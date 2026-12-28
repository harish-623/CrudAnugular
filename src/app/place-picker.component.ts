import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, forwardRef, HostListener, Input, OnDestroy } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Subscription } from 'rxjs';
import { environment } from 'src/environments/environment';

interface MapPlace {
  value: string;
  label: string;
}

@Component({
  selector: 'app-place-picker',
  standalone: true,
  imports: [CommonModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PlacePickerComponent), multi: true }],
  templateUrl: './place-picker.component.html',
  styleUrls: ['./place-picker.component.css']
})
export class PlacePickerComponent implements ControlValueAccessor, OnDestroy {
  @Input() inputId = 'place';
  @Input() placeholder = 'Enter city or pickup point';
  value = '';
  disabled = false;
  loading = false;
  open = false;
  message = '';
  places: MapPlace[] = [];
  private request?: Subscription;
  private change: (value: string) => void = () => {};
  private touched: () => void = () => {};

  constructor(private http: HttpClient, private host: ElementRef<HTMLElement>) {}

  writeValue(value: string | null): void {
    this.close();
    this.value = value || '';
  }
  registerOnChange(fn: (value: string) => void): void { this.change = fn; }
  registerOnTouched(fn: () => void): void { this.touched = fn; }
  setDisabledState(disabled: boolean): void {
    this.disabled = disabled;
    if (disabled) this.close();
  }
  onInput(value: string): void {
    this.close();
    this.value = value;
    this.change(value);
  }
  onBlur(): void { this.touched(); }

  search(event?: Event): void {
    event?.preventDefault();
    if (this.disabled) return;
    this.close();
    this.open = true;
    const query = this.value.trim();
    if (query.length < 3 || query.length > 120) {
      this.message = 'Enter 3–120 characters to search for a place.';
      return;
    }
    if (!localStorage.getItem('token')) {
      this.message = 'Sign in for map suggestions, or enter the location manually.';
      return;
    }
    this.loading = true;
    this.request = this.http.get<MapPlace[]>(environment.apiUrl + '/places/search', { params: { q: query } }).subscribe({
      next: results => {
        this.loading = false;
        this.places = Array.isArray(results) ? results : [];
        this.message = this.places.length ? '' : 'No places found. Try another name or keep your typed location.';
      },
      error: (error: HttpErrorResponse) => {
        this.loading = false;
        this.message = error.status === 429
          ? 'Please wait a moment before searching again.'
          : 'Map search is unavailable. You can still enter your location manually.';
      }
    });
  }

  selectPlace(place: MapPlace): void {
    this.value = place.value;
    this.change(place.value);
    this.touched();
    this.close();
  }

  @HostListener('document:click', ['$event'])
  onOutsideClick(event: MouseEvent): void {
    if (event.target instanceof Node && !this.host.nativeElement.contains(event.target)) this.close();
  }

  close(event?: Event): void {
    event?.preventDefault();
    this.request?.unsubscribe();
    this.request = undefined;
    this.loading = false;
    this.open = false;
    this.places = [];
    this.message = '';
  }
  ngOnDestroy(): void { this.close(); }
}
