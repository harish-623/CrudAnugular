import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { catchError, exhaustMap, map, merge, of, Subject, takeUntil, timer } from 'rxjs';
import { environment } from '../environments/environment';

type Mode = 'chat' | 'passenger' | 'driver';
interface Point { lat: number; lon: number; }
interface Message { id: number; mine: boolean; text: string; createdAt: string; }
interface ChatPage { otherName: string; canSend: boolean; items: Message[]; nextBefore: number | null; }
interface LocationFix { latitude: number; longitude: number; accuracyM: number; speedMps: number | null; updatedAt: string; }
interface Tracking { status: string; from: string; to: string; origin: Point | null; destination: Point | null;
  location: LocationFix | null; remainingKm: number | null; estimatedMinutes: number | null; }
interface Marker { label: string; x: number; y: number; kind: string; }
interface Segment { left: number; top: number; width: number; angle: number; }

export function combineMessages(old: Message[], incoming: Message[]): Message[] {
  const byId = new Map(old.map(item => [item.id, item]));
  incoming.forEach(item => byId.set(item.id, item));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

@Component({
  selector: 'app-journey-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './journey-panel.component.html',
  styleUrls: ['./journey-panel.component.css']
})
export class JourneyPanelComponent implements OnInit, OnDestroy {
  @ViewChild('messageList') messageList?: ElementRef<HTMLDivElement>;
  mode: Mode = 'chat';
  id = 0;
  loading = true;
  error = '';
  actionError = '';
  otherName = '';
  canSend = false;
  messages: Message[] = [];
  cursor: number | null = null;
  loadedOlder = false;
  olderLoading = false;
  draft = '';
  sending = false;
  private messageRef: { text: string; id: string } | null = null;
  track: Tracking | null = null;
  consent = false;
  starting = false;
  session: string | null = null;
  private geoTimer?: ReturnType<typeof setInterval>;
  private geoBusy = false;
  private generation = 0;
  private destroyed = false;
  private readonly destroy$ = new Subject<void>();
  private readonly refresh$ = new Subject<void>();
  private token = '';
  private readonly root = environment.apiUrl + '/journey';

  constructor(private route: ActivatedRoute, private router: Router, private http: HttpClient) {}

  get title(): string { return this.mode === 'chat' ? 'Trip messages' : this.mode === 'driver' ? 'Share live location' : 'Live trip tracking'; }
  get url(): string { return this.mode === 'driver' ? this.root + '/rides/' + this.id : this.root + '/bookings/' + this.id; }
  get sharing(): boolean { return this.session !== null; }
  get backRoute(): any[] { return this.mode === 'driver' ? ['/start-ride', this.id] : ['/my-rides']; }
  get ownDriverConversation(): boolean { return this.mode === 'chat' && this.route.snapshot.queryParamMap.get('from') === 'driver'; }

  ngOnInit(): void {
    this.token = localStorage.getItem('token') || '';
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe(params => {
      const id = Number(params.get('id'));
      const mode = this.route.snapshot.data['mode'] as Mode;
      if (this.id === id && this.mode === mode) return;
      this.stopSharing();
      this.id = id; this.mode = mode;
      this.messages = []; this.track = null; this.cursor = null; this.loadedOlder = false;
      this.canSend = false; this.loading = true; this.error = ''; this.actionError = '';
      this.otherName = ''; this.draft = ''; this.messageRef = null; this.sending = false; this.olderLoading = false;
      if (!this.token || !Number.isSafeInteger(id) || id < 1) {
        this.loading = false; this.error = 'Sign in and choose a valid booking or ride.'; return;
      }
      this.refresh$.next();
    });
    merge(timer(0, 5000), this.refresh$).pipe(
      exhaustMap(() => {
        if (!this.authenticated() || !Number.isSafeInteger(this.id) || this.id < 1 || document.hidden) return of(null);
        const id = this.id, mode = this.mode;
        const path = this.url + (mode === 'chat' ? '/messages' : '/tracking');
        return this.http.get<ChatPage | Tracking>(path).pipe(
          map(data => ({ data, id, mode, failure: null as HttpErrorResponse | null })),
          catchError((failure: HttpErrorResponse) => of({ data: null, id, mode, failure })));
      }), takeUntil(this.destroy$)
    ).subscribe(result => {
      if (!result || !this.authenticated() || result.id !== this.id || result.mode !== this.mode) return;
      this.loading = false;
      if (result.failure || !result.data) {
        this.error = this.describeError(result.failure, 'Unable to refresh this journey. Trying again shortly.');
        // Fail closed: never show previous coordinates or conversation after access is revoked.
        this.track = null;
        if (result.failure?.status === 404 || result.failure?.status === 403 || result.failure?.status === 401) {
          this.messages = []; this.otherName = ''; this.canSend = false; this.cursor = null; this.loadedOlder = false;
          this.stopSharing();
        }
        return;
      }
      this.error = '';
      if (this.mode === 'chat') {
        const page = result.data as ChatPage;
        this.otherName = page.otherName; this.canSend = page.canSend;
        const list = this.messageList?.nativeElement;
        const atBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        this.messages = combineMessages(this.messages, page.items);
        if (atBottom) this.scrollToBottom();
        if (!this.loadedOlder) this.cursor = page.nextBefore;
      } else {
        this.track = result.data as Tracking;
        if (this.track.status !== 'ONGOING' && this.sharing) this.stopSharing();
      }
    });
  }

  private authenticated(): boolean {
    if (this.destroyed) return false;
    if (!this.token || this.token !== localStorage.getItem('token')) {
      this.messages = []; this.track = null; this.otherName = ''; this.draft = ''; this.canSend = false;
      this.stopSharing(false);
      return false;
    }
    return true;
  }
  private describeError(err: HttpErrorResponse | null, fallback: string): string {
    if (err?.status === 404 || err?.status === 403) return 'This journey is not available to your account or the booking is no longer confirmed.';
    if (err?.status === 409) return 'The trip or sharing session changed. Refresh or start sharing again.';
    if (err?.status === 429) return 'Too many requests. Wait a moment and try again.';
    return fallback;
  }
  refresh(): void { this.refresh$.next(); }
  loadOlder(): void {
    if (!this.authenticated() || this.cursor === null || this.olderLoading) return;
    const id = this.id;
    this.olderLoading = true; this.actionError = '';
    this.http.get<ChatPage>(this.url + '/messages', { params: { before: String(this.cursor) } }).pipe(takeUntil(this.destroy$)).subscribe({
      next: page => {
        if (!this.authenticated() || this.id !== id || this.mode !== 'chat') return;
        const list = this.messageList?.nativeElement;
        const previousHeight = list?.scrollHeight ?? 0;
        const previousTop = list?.scrollTop ?? 0;
        this.olderLoading = false; this.loadedOlder = true; this.cursor = page.nextBefore; this.messages = combineMessages(this.messages, page.items);
        requestAnimationFrame(() => {
          if (!this.destroyed && list) list.scrollTop = previousTop + list.scrollHeight - previousHeight;
        });
      },
      error: err => {
        if (!this.authenticated() || this.id !== id || this.mode !== 'chat') return;
        this.olderLoading = false; this.actionError = this.describeError(err, 'Could not load earlier messages.');
      }
    });
  }
  send(): void {
    const text = this.draft.trim();
    if (!this.authenticated() || !this.canSend || !text || text.length > 1000 || this.sending) return;
    const id = this.id;
    if (!this.messageRef || this.messageRef.text !== text) {
      if (!globalThis.crypto?.randomUUID) { this.actionError = 'Open VyroPool over HTTPS or localhost to send messages securely.'; return; }
      this.messageRef = { text, id: crypto.randomUUID() };
    }
    this.sending = true; this.actionError = '';
    this.http.post<Message>(this.url + '/messages', { text, clientId: this.messageRef.id }).pipe(takeUntil(this.destroy$)).subscribe({
      next: message => {
        if (!this.authenticated() || this.id !== id || this.mode !== 'chat') return;
        this.sending = false; this.messages = combineMessages(this.messages, [message]);
        this.draft = ''; this.messageRef = null; this.scrollToBottom(); this.refresh();
      },
      error: err => {
        if (!this.authenticated() || this.id !== id || this.mode !== 'chat') return;
        this.sending = false; this.actionError = this.describeError(err, 'Message not confirmed. Retry to send it safely.');
      }
    });
  }

  startSharing(): void {
    if (!this.authenticated() || this.mode !== 'driver' || this.track?.status !== 'ONGOING'
        || !this.consent || this.sharing || this.starting) return;
    if (!navigator.geolocation || !window.isSecureContext) {
      this.actionError = 'GPS requires browser permission and HTTPS or localhost.'; return;
    }
    this.starting = true; this.actionError = '';
    const id = this.id, generation = ++this.generation;
    this.http.post<{ sessionId: string }>(this.url + '/sharing', { consent: true }).subscribe({
      next: response => {
        if (this.destroyed || this.generation !== generation || this.id !== id || !this.authenticated() || document.hidden) {
          this.http.post(this.root + '/rides/' + id + '/stop-sharing', { sessionId: response.sessionId }).subscribe({ error: () => {} });
          return;
        }
        this.starting = false; this.session = response.sessionId;
        this.capture(); this.geoTimer = setInterval(() => this.capture(), 8000);
      },
      error: err => {
        if (this.generation !== generation || this.destroyed) return;
        this.starting = false; this.actionError = this.describeError(err, 'Could not start location sharing.');
      }
    });
  }
  private capture(): void {
    if (!this.authenticated() || !this.session || this.geoBusy || this.destroyed || document.hidden) return;
    this.geoBusy = true;
    const generation = this.generation, session = this.session;
    navigator.geolocation.getCurrentPosition(position => {
      if (this.destroyed || this.generation !== generation || !this.authenticated() || document.hidden) return;
      const c = position.coords;
      this.http.put<void>(this.url + '/location', { sessionId: session, latitude: c.latitude, longitude: c.longitude,
        accuracyM: c.accuracy, speedMps: c.speed !== null && c.speed >= 0 ? c.speed : null })
        .pipe(takeUntil(this.destroy$)).subscribe({
          next: () => { if (this.generation === generation) { this.geoBusy = false; this.refresh(); } },
          error: err => {
            if (this.generation !== generation) return;
            this.geoBusy = false; this.stopSharing(); this.actionError = this.describeError(err, 'Could not upload GPS. Location sharing stopped.');
          }
        });
    }, issue => {
      if (this.generation !== generation || this.destroyed) return;
      this.geoBusy = false; this.stopSharing();
      this.actionError = issue.code === 1 ? 'Location permission was denied. Allow GPS in the browser and try again.' : 'GPS is unavailable. Location sharing stopped.';
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  stopSharing(notify = true): void {
    const session = this.session, id = this.id;
    this.generation++; this.session = null; this.starting = false; this.geoBusy = false; this.consent = false;
    if (this.geoTimer !== undefined) clearInterval(this.geoTimer);
    this.geoTimer = undefined;
    if (this.mode === 'driver' && this.track) this.track = { ...this.track, location: null, remainingKm: null, estimatedMinutes: null };
    if (session && notify) this.http.post(this.root + '/rides/' + id + '/stop-sharing', { sessionId: session })
      .subscribe({ next: () => { if (!this.destroyed && this.id === id) this.refresh(); }, error: () => {
        if (!this.destroyed) this.actionError = 'GPS stopped locally. The server location will expire automatically within 45 seconds.';
      } });
  }

  @HostListener('document:visibilitychange') visibility(): void {
    if (document.hidden) { if (this.sharing || this.starting) this.stopSharing(); this.track = null; }
    else this.refresh();
  }
  @HostListener('window:storage') sessionChanged(): void { this.authenticated(); }
  @HostListener('window:pagehide') leave(): void { this.stopSharing(); }
  ngOnDestroy(): void {
    this.destroyed = true; this.stopSharing(); this.destroy$.next(); this.destroy$.complete(); this.refresh$.complete();
    this.messages = []; this.track = null; this.draft = '';
  }
  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const list = this.messageList?.nativeElement;
      if (!this.destroyed && list) list.scrollTop = list.scrollHeight;
    });
  }
  trackByMessage(_: number, message: Message): number { return message.id; }

  get markers(): Marker[] {
    const t = this.track;
    if (!t) return [];
    const raw: { point: Point; label: string; kind: string }[] = [];
    if (t.origin) raw.push({ point: t.origin, label: 'Departure', kind: 'origin' });
    if (t.destination) raw.push({ point: t.destination, label: 'Destination', kind: 'destination' });
    if (t.location) raw.push({ point: { lat: t.location.latitude, lon: t.location.longitude }, label: 'Vehicle', kind: 'vehicle' });
    if (!raw.length) return [];
    const lats = raw.map(p => p.point.lat), lons = raw.map(p => p.point.lon);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const spanLat = Math.max(.01, maxLat - minLat), spanLon = Math.max(.01, maxLon - minLon);
    return raw.map(p => ({ label: p.label, kind: p.kind, x: 12 + (p.point.lon - minLon + (spanLon - (maxLon - minLon)) / 2) / spanLon * 76,
      y: 12 + (maxLat - p.point.lat + (spanLat - (maxLat - minLat)) / 2) / spanLat * 76 }));
  }
  // The preview uses a fixed 2:1 panel, so use that aspect when drawing the straight line.
  get segment(): Segment | null {
    const a = this.markers.find(m => m.kind === 'vehicle') || this.markers.find(m => m.kind === 'origin');
    const b = this.markers.find(m => m.kind === 'destination');
    if (!a || !b) return null;
    const dx = b.x - a.x, dy = (b.y - a.y) / 2;
    return { left: a.x, top: a.y, width: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) * 180 / Math.PI };
  }
  get mapLink(): string | null {
    const p = this.track?.location;
    return p ? 'https://www.openstreetmap.org/?mlat=' + encodeURIComponent(String(p.latitude)) +
      '&mlon=' + encodeURIComponent(String(p.longitude)) + '#map=15/' + encodeURIComponent(String(p.latitude)) + '/' + encodeURIComponent(String(p.longitude)) : null;
  }
}
