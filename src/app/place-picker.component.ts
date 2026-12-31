import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, EventEmitter, forwardRef, HostListener, Input, OnDestroy, Output } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Subscription } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface PlaceCoordinates { lat: number; lon: number; }

export function routeCoordinates(from: PlaceCoordinates | null, to: PlaceCoordinates | null): Record<string, number> {
  return from && to ? { fromLat: from.lat, fromLon: from.lon, toLat: to.lat, toLon: to.lon } : {};
}

interface MapPlace {
  value: string;
  label: string;
  lat?: string;
  lon?: string;
  source?: string;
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
  @Output() coordinatesChange = new EventEmitter<PlaceCoordinates | null>();
  @Input() inputId = 'place';
  @Input() placeholder = 'Enter city or pickup point';
  value = '';
  disabled = false;
  loading = false;
  open = false;
  message = '';
  places: MapPlace[] = [];
  selectedSource = '';
  get offlineResults(): boolean { return this.places.some(place => place.source === 'GEONAMES_CITY'); }
  get managedResults(): boolean { return this.places.some(place => place.source === 'GEOAPIFY'); }
  private request?: Subscription;
  private change: (value: string) => void = () => {};
  private touched: () => void = () => {};

  constructor(private http: HttpClient, private host: ElementRef<HTMLElement>) {}

  writeValue(value: string | null): void {
    this.close();
    this.value = value || '';
    this.selectedSource = '';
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
    this.selectedSource = '';
    this.change(value);
    this.coordinatesChange.emit(null);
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
        this.message = this.places.length ? '' : 'No places found. Try a nearby city; street and landmark search requires a configured map provider.';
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
    this.selectedSource = place.source === 'GEONAMES_CITY' ? 'City centre selected (offline)' : 'Mapped location selected';
    this.change(place.value);
    const lat = place.lat == null ? NaN : Number(place.lat);
    const lon = place.lon == null ? NaN : Number(place.lon);
    this.coordinatesChange.emit(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null);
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
