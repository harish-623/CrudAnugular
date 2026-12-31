import { PageRefresh, sameData } from '../page-refresh';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { environment } from 'src/environments/environment';

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type ReviewFilter = ReviewStatus | 'ALL';
export interface DriverApplication {
  userId: number;
  fullname: string | null;
  dlNumber: string;
  status: ReviewStatus;
  hasDocument: boolean;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: number | null;
  rejectionReason: string | null;
  version: number;
}
interface ReviewPage {
  content: DriverApplication[];
  totalElements: number;
  totalPages: number;
}

@Component({
  selector: 'app-admin-driver-verification',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './admin-driver-verification.component.html',
  styleUrls: ['./admin-driver-verification.component.css']
})
export class AdminDriverVerificationComponent implements OnInit, OnDestroy {
  readonly filters: readonly ReviewFilter[] = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];
  filter: ReviewFilter = 'PENDING';
  rows: DriverApplication[] = [];
  page = 0;
  readonly pageSize = 20;
  totalPages = 0;
  total = 0;
  loading = false;
  saving = false;
  forbidden = false;
  error = '';
  notice = '';
  previewError = '';
  selected?: DriverApplication;
  previewUrl?: string;
  previewLoading = false;
  documentLoaded = false;
  reviewed = false;
  reason = '';
  zoom = false;
  private listRequest?: Subscription;
  private previewRequest?: Subscription;
  private destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  private readonly base = environment.apiUrl + '/admin/drivers';

  constructor(private http: HttpClient, private router: Router) {}

  ngOnInit(): void {
    if (!localStorage.getItem('token')) {
      this.router.navigate(['/login'], { queryParams: { returnTo: '/admin/driver-verification' } });
      return;
    }
    this.load();
    this.live.watch(this.destroy$, () => {
      if (!this.loading && !this.saving && !this.selected && !this.forbidden) this.load(true);
    });
  }

  load(silent = false): void {
    this.listRequest?.unsubscribe();
    if (!silent) {
      this.closeReview();
      this.error = '';
      this.loading = true;
      this.rows = [];
      this.total = 0;
      this.totalPages = 0;
    }
    this.listRequest = this.live.track(this.http.get<ReviewPage>(this.base, {
      params: { status: this.filter, page: this.page, size: this.pageSize }
    })).pipe(takeUntil(this.destroy$)).subscribe({
      next: result => {
        this.loading = false;
        if (silent && this.selected) return;
        this.error = '';
        this.rows = sameData(this.rows, result.content);
        this.total = result.totalElements;
        this.totalPages = result.totalPages;
        if (this.page > 0 && this.rows.length === 0) { this.page = Math.max(0, result.totalPages - 1); this.load(silent); }
      },
      error: err => { this.loading = false; if (!silent || err.status === 403) this.handleError(err); }
    });
  }

  setFilter(filter: ReviewFilter): void {
    if (this.saving) return;
    this.filter = filter;
    this.page = 0;
    this.notice = '';
    this.load();
  }

  goPage(page: number): void {
    if (this.saving || page < 0 || page >= this.totalPages) return;
    this.page = page;
    this.load();
  }

  openReview(row: DriverApplication): void {
    if (this.saving) return;
    this.closeReview();
    this.selected = row;
    this.notice = '';
    if (!row.hasDocument) return;
    this.previewLoading = true;
    this.previewRequest = this.http.get(this.base + '/' + row.userId + '/document', {
      params: { version: row.version }, responseType: 'blob'
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: blob => {
        this.previewLoading = false;
        if (!['image/png', 'image/jpeg'].includes(blob.type)) {
          this.previewError = 'Unsupported licence image.';
          return;
        }
        this.previewUrl = URL.createObjectURL(blob);
      },
      error: err => {
        this.previewLoading = false;
        if (err.status === 403) this.handleError(err);
        else this.previewError = err.status === 409 ? 'Application changed. Refresh the queue.' : 'Unable to load the document. Reopen this application to retry.';
      }
    });
  }

  closeReview(): void {
    this.previewRequest?.unsubscribe();
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = undefined;
    this.selected = undefined;
    this.previewLoading = false;
    this.documentLoaded = false;
    this.reviewed = false;
    this.reason = '';
    this.previewError = '';
    this.zoom = false;
  }

  get canApprove(): boolean {
    return this.selected?.status === 'PENDING' && this.selected.hasDocument &&
      this.documentLoaded && this.reviewed && !this.saving;
  }

  get canReject(): boolean {
    return this.selected?.status === 'PENDING' && this.reason.trim().length > 0 &&
      this.reason.trim().length <= 500 && !this.saving;
  }

  decide(decision: 'APPROVED' | 'REJECTED'): void {
    const row = this.selected;
    if (!row || (decision === 'APPROVED' ? !this.canApprove : !this.canReject)) return;
    this.saving = true;
    this.error = '';
    this.http.put(this.base + '/' + row.userId + '/verify', {
      decision, reason: decision === 'REJECTED' ? this.reason.trim() : null, version: row.version
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.saving = false;
        this.notice = decision === 'APPROVED' ? 'Driver approved. They can now publish rides.' : 'Driver rejected. The reason is available to the applicant.';
        this.load();
      },
      error: err => {
        this.saving = false;
        if (err.status === 409) {
          this.closeReview();
          this.load();
          this.notice = 'Application changed. Please review the latest version before deciding.';
        } else this.handleError(err);
      }
    });
  }

  private handleError(err: HttpErrorResponse): void {
    if (err.status === 403) {
      this.forbidden = true;
      this.rows = [];
      this.closeReview();
      this.error = 'This page is restricted to administrators.';
    } else {
      this.error = typeof err.error?.message === 'string' ? err.error.message : 'Unable to complete the request. Please try again.';
    }
  }

  ngOnDestroy(): void {
    this.listRequest?.unsubscribe();
    this.closeReview();
    this.destroy$.next();
    this.destroy$.complete();
  }
}
