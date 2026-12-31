import { PageRefresh, sameData } from './page-refresh';
import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, Subject } from 'rxjs';
import { environment } from '../environments/environment';

export interface RideReview { rating: number; feedback: string; createdAt?: string; }
interface RatingSummary { averageRating: number | null; reviewCount: number; reviews: RideReview[]; }

@Component({
  selector: 'app-driver-ratings',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="ratings" [attr.aria-label]="heading">
      <h2>{{ heading }}</h2>
      <p *ngIf="loading" role="status">Loading verified reviews…</p>
      <p *ngIf="failed" role="alert">Reviews could not be loaded. <button type="button" class="retry" (click)="load()">Try again</button></p>
      <ng-container *ngIf="summary">
        <p *ngIf="!summary.reviewCount">No verified reviews yet.</p>
        <ng-container *ngIf="summary.reviewCount">
          <div class="rating-overview"><span class="rating-star" aria-hidden="true">★</span>
            <strong>{{ summary.averageRating | number:'1.1-1' }} / 5</strong>
            <span>{{ summary.reviewCount }} verified {{ summary.reviewCount === 1 ? 'review' : 'reviews' }}</span>
          </div>
          <details *ngIf="summary.reviews.length">
            <summary>Recent passenger reviews</summary>
            <article *ngFor="let review of summary.reviews">
              <strong>{{ review.rating }} / 5</strong><span class="review-date" *ngIf="review.createdAt">{{ review.createdAt | date:'dd MMM yyyy' }}</span>
              <p *ngIf="review.feedback">{{ review.feedback }}</p>
            </article>
          </details>
        </ng-container>
      </ng-container>
    </section>`,
  styles: [`
    :host { display:block; margin:0 0 1.25rem; }
    .ratings { padding:1.25rem; border:1px solid #dce7df; border-radius:1rem; background:#fff; color:#183a30; }
    h2 { font-size:1.08rem; font-weight:700; margin:0 0 .75rem; }
    p { margin:0; color:#53665d; overflow-wrap:anywhere; white-space:pre-wrap; }
    .rating-overview { display:flex; align-items:center; gap:.65rem; flex-wrap:wrap; }
    .rating-overview strong { font-size:1.35rem; }
    .rating-star { color:#ad7817; font-size:1.5rem; }
    details { border-top:1px solid #e2e9e4; margin-top:1rem; padding-top:.8rem; }
    summary,.retry { color:#176857; cursor:pointer; font-weight:650; }
    .retry { border:0; background:transparent; text-decoration:underline; }
    article { padding:.9rem 0; border-bottom:1px solid #e2e9e4; }
    article:last-child { border:0; padding-bottom:0; }
    .review-date { color:#6a7972; font-size:.85rem; margin-left:.75rem; }
    article p { margin-top:.35rem; }
  `]
})
export class DriverRatingsComponent implements OnChanges, OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  ngOnInit(): void { this.live.watch(this.destroy$, () => { if (!this.loading) this.load(true); }); }
  @Input() driverId: number | string | null = null;
  @Input() heading = 'Driver ratings';
  summary?: RatingSummary;
  loading = false;
  failed = false;
  private request?: Subscription;

  constructor(private http: HttpClient) {}
  ngOnChanges(): void { this.load(); }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.destroy$.next(); this.destroy$.complete(); }

  load(silent = false): void {
    this.request?.unsubscribe();
    if (!silent) { this.summary = undefined; this.failed = false; }
    const id = Number(this.driverId);
    if (!Number.isSafeInteger(id) || id <= 0) { this.loading = false; this.failed = true; return; }
    if (!silent) this.loading = true;
    this.request = this.live.track(this.http.get<RatingSummary>(`${environment.apiUrl}/ratings/drivers/${id}`)).subscribe({
      next: summary => { this.summary = sameData(this.summary, summary); this.failed = false; this.loading = false; },
      error: () => { if (!silent) this.failed = true; this.loading = false; }
    });
  }
}
