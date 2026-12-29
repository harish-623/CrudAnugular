import { CommonModule } from '@angular/common';
import { Component, Injectable, OnDestroy, OnInit } from '@angular/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import { AuthService } from './auth.service';

export type ToastTone = 'success' | 'info' | 'error';
export interface BookingToast { id: number; tone: ToastTone; title: string; message: string; }

@Injectable({ providedIn: 'root' })
export class BookingToastService {
  private readonly toasts = new BehaviorSubject<BookingToast[]>([]);
  readonly toasts$ = this.toasts.asObservable();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private nextId = 0;

  show(tone: ToastTone, title: string, message: string): number {
    const id = ++this.nextId;
    const notices = [...this.toasts.value, { id, tone, title, message }];
    // Keep a small, bounded queue so notifications never cover the whole screen.
    while (notices.length > 3) {
      const removed = notices.shift()!;
      this.pause(removed.id);
    }
    this.toasts.next(notices);
    this.resume(id);
    return id;
  }

  dismiss(id: number): void {
    this.pause(id);
    this.toasts.next(this.toasts.value.filter(toast => toast.id !== id));
  }

  pause(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(id);
  }

  resume(id: number): void {
    this.pause(id);
    const toast = this.toasts.value.find(item => item.id === id);
    if (toast && toast.tone !== 'error') this.timers.set(id, setTimeout(() => this.dismiss(id), 8000));
  }

  clear(): void {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
    this.toasts.next([]);
  }
}

@Component({
  selector: 'app-booking-toast',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="toast-stack" aria-label="Booking notifications">
      <article *ngFor="let toast of service.toasts$ | async; trackBy: trackToast"
        class="booking-toast" [class.toast--success]="toast.tone === 'success'"
        [class.toast--error]="toast.tone === 'error'" [class.toast--info]="toast.tone === 'info'"
        (mouseenter)="service.pause(toast.id)" (mouseleave)="onLeave($event, toast.id)"
        (focusin)="service.pause(toast.id)" (focusout)="onBlur($event, toast.id)">
        <span class="toast-icon" aria-hidden="true">
          <span *ngIf="toast.tone === 'success'">✓</span>
          <span *ngIf="toast.tone === 'info'">i</span>
          <span *ngIf="toast.tone === 'error'">!</span>
        </span>
        <div class="toast-content" [attr.role]="toast.tone === 'error' ? 'alert' : 'status'" aria-atomic="true">
          <strong>{{ toast.title }}</strong><p>{{ toast.message }}</p>
        </div>
        <button type="button" (click)="service.dismiss(toast.id)" class="toast-dismiss" aria-label="Dismiss notification">×</button>
      </article>
    </section>`,
  styles: [`
    :host { position:fixed; z-index:1500; top:calc(84px + env(safe-area-inset-top, 0px)); right:24px;
      width:min(390px, calc(100vw - 48px)); pointer-events:none; }
    .toast-stack { display:flex; flex-direction:column; gap:10px; }
    .booking-toast { --tone:#176857; --tint:#e3f0e9; pointer-events:auto; background:#fff;
      border:1px solid #dce7df; border-left:4px solid var(--tone); border-radius:14px;
      box-shadow:0 12px 36px rgba(14,54,41,.14); display:grid; grid-template-columns:40px minmax(0, 1fr) 30px;
      align-items:start; gap:12px; padding:16px 12px 16px 14px; animation:toast-in .2s ease-out; }
    .toast--info { --tone:#93641b; --tint:#fcf1da; }
    .toast--error { --tone:#ad3e3e; --tint:#fbe7e7; }
    .toast-icon { width:40px; height:40px; border-radius:12px; display:grid; place-items:center;
      font-size:1.35rem; font-weight:750; color:var(--tone); background:var(--tint); }
    .toast-content { min-width:0; }
    .toast-content strong { display:block; color:#173b31; font-size:15px; line-height:1.4; font-weight:700; }
    .toast-content p { margin:4px 0 0; color:#53665d; font-size:13px; line-height:1.55; overflow-wrap:anywhere; }
    .toast-dismiss { background:transparent; border:0; color:#5e7067; border-radius:6px; font-size:1.4rem;
      line-height:1; min-height:30px; width:30px; cursor:pointer; }
    .toast-dismiss:hover { background:#eef4f0; }
    .toast-dismiss:focus-visible { outline:2px solid #176857; outline-offset:2px; }
    @keyframes toast-in { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:translateY(0); } }
    @media (max-width:600px) { :host { right:12px; top:calc(74px + env(safe-area-inset-top,0px)); width:calc(100vw - 24px); } }
    @media (prefers-reduced-motion:reduce) { .booking-toast { animation:none; } }
  `]
})
export class BookingToastComponent implements OnInit, OnDestroy {
  private authSubscription?: Subscription;
  constructor(public service: BookingToastService, private auth: AuthService) {}
  ngOnInit(): void {
    this.authSubscription = this.auth.isLoggedIn$.subscribe(loggedIn => { if (!loggedIn) this.service.clear(); });
  }
  ngOnDestroy(): void { this.authSubscription?.unsubscribe(); this.service.clear(); }
  trackToast(_index: number, toast: BookingToast): number { return toast.id; }
  onLeave(event: MouseEvent, id: number): void {
    if (!(event.currentTarget as HTMLElement).contains(document.activeElement)) this.service.resume(id);
  }
  onBlur(event: FocusEvent, id: number): void {
    const target = event.currentTarget as HTMLElement;
    if (!target.contains(event.relatedTarget as Node | null) && !target.matches(':hover')) this.service.resume(id);
  }
}
