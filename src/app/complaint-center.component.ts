import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { environment } from '../environments/environment';
import { PageRefresh } from './page-refresh';

type Status = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
type Filter = 'ALL' | Status;
interface BookingOption {
  bookingId: number; from: string; to: string; date: string; status: string; otherName: string; role: 'DRIVER' | 'PASSENGER';
}
interface Report {
  id: number; bookingId: number; category: string; description: string; status: Status; response: string | null;
  version: number; createdAt: string; updatedAt: string; from: string; to: string; date: string;
  reporterId?: number; reportedUserId?: number; reporterName?: string; reportedName?: string;
}
interface ReportPage { items: Report[]; nextBefore: number | null; counts?: Record<Status, number>; }

@Component({
  selector: 'app-complaint-center',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <main class="complaint-page">
      <header class="complaint-heading">
        <div><p class="section-kicker">{{ adminMode ? 'Administration' : 'Trust & safety' }}</p>
          <h1>{{ adminMode ? 'Complaint management' : 'Report a ride concern' }}</h1>
          <p>{{ adminMode ? 'Review booking reports and record a fair resolution.' : 'Submit a private report about a booking and track its progress.' }}</p>
        </div>
        <a [routerLink]="adminMode ? '/admin/driver-verification' : '/my-rides'" class="button button--secondary">{{ adminMode ? 'Driver verification' : 'My rides' }}</a>
      </header>
      <section class="complaint-box" *ngIf="!signedIn">
        <h2>Sign in to continue</h2><p>Complaint records are private.</p><a routerLink="/login" class="button button--primary">Sign in</a>
      </section>
      <ng-container *ngIf="signedIn">
        <div *ngIf="adminMode" class="status-grid" aria-label="Complaint statistics">
          <button *ngFor="let item of filters" type="button" class="stat" [class.active]="filter===item.value" (click)="setFilter(item.value)" [disabled]="busy || !!reviewing" [attr.aria-pressed]="filter===item.value">
            <span>{{ item.label }}</span><strong>{{ countFor(item.value) }}</strong>
          </button>
        </div>
        <section *ngIf="!adminMode" class="complaint-box">
          <h2>New report</h2>
          <p class="muted">For an immediate threat, contact emergency services. This form is not monitored as an emergency channel.</p>
          <p *ngIf="bookingLoading" role="status">Loading your bookings…</p>
          <p *ngIf="bookingError" class="error" role="alert">{{ bookingError }} <button type="button" class="text-button" (click)="loadBookings()">Retry</button></p>
          <form *ngIf="bookings.length" class="report-form" (ngSubmit)="submit()">
            <label for="complaint-booking">Booking</label>
            <select id="complaint-booking" [(ngModel)]="bookingId" name="bookingId" required [disabled]="saving">
              <option [ngValue]="null">Select a booking</option>
              <option *ngFor="let booking of bookings" [ngValue]="booking.bookingId">#{{ booking.bookingId }} · {{ booking.from }} → {{ booking.to }} · {{ booking.role === 'DRIVER' ? 'Passenger' : 'Driver' }}: {{ booking.otherName }}</option>
            </select>
            <p class="muted" *ngIf="selectedBooking as selected">Booking date: {{ selected.date || 'Unavailable' }} · {{ selected.status }}. The report is about the other participant.</p>
            <label for="complaint-category">Category</label>
            <select id="complaint-category" [(ngModel)]="category" name="category" required [disabled]="saving">
              <option value="">Select a category</option><option *ngFor="let item of categories" [value]="item.value">{{ item.label }}</option>
            </select>
            <label for="complaint-description">Describe the concern</label>
            <textarea id="complaint-description" name="description" [(ngModel)]="description" rows="5" maxlength="1000" required [disabled]="saving" placeholder="What happened? Include useful context, but never include passwords, OTPs or unnecessary personal information."></textarea>
            <div class="form-foot"><span class="muted">{{ description.length }}/1000 · Minimum 10 characters</span><button type="submit" class="button button--primary" [disabled]="busy || !bookingId || !category || description.trim().length < 10">{{ saving ? 'Submitting…' : 'Submit report' }}</button></div>
            <p class="muted">One report per booking per participant. Only you and authorized administrators can view your report.</p>
          </form>
          <p *ngIf="!bookingLoading && !bookingError && !bookings.length" class="empty">You don't have any bookings to report yet.</p>
          <p *ngIf="submissionError" class="error" role="alert">{{ submissionError }}</p>
          <p *ngIf="success" class="success" role="status">{{ success }}</p>
        </section>
        <section class="complaint-box history">
          <div class="history-heading"><h2>{{ adminMode ? 'Complaint queue' : 'My reports' }}</h2><button class="button button--secondary" type="button" (click)="refresh()" [disabled]="busy || !!reviewing">Refresh</button></div>
          <p *ngIf="loading" role="status">Loading reports…</p>
          <p *ngIf="error" class="error" role="alert">{{ error }}</p>
          <p *ngIf="reviewSuccess" class="success" role="status">{{ reviewSuccess }}</p>
          <p *ngIf="!loading && !error && !reports.length" class="empty">{{ adminMode ? 'No complaints in this category.' : 'No reports submitted yet.' }}</p>
          <article *ngFor="let item of reports; trackBy: trackReport" class="report-card">
            <div class="report-head">
              <div><span class="ref">Report #{{ item.id }} · Booking #{{ item.bookingId }}</span><h3>{{ categoryLabel(item.category) }}</h3><p class="muted">{{ item.from }} → {{ item.to }} · {{ item.date }}</p></div>
              <span class="status" [attr.data-status]="item.status">{{ statusLabel(item.status) }}</span>
            </div>
            <p *ngIf="adminMode" class="participant"><strong>Reporter:</strong> {{ item.reporterName }} (#{{ item.reporterId }}) <span>·</span> <strong>Reported participant:</strong> {{ item.reportedName }} (#{{ item.reportedUserId }})</p>
            <p class="description">{{ item.description }}</p>
            <p class="muted">Submitted {{ item.createdAt | date:'dd MMM yyyy, h:mm a' }} · Updated {{ item.updatedAt | date:'dd MMM yyyy, h:mm a' }}</p>
            <div class="admin-response" *ngIf="item.response"><strong>Administrator response</strong><p>{{ item.response }}</p></div>
            <div *ngIf="adminMode && item.status !== 'RESOLVED' && item.status !== 'DISMISSED'" class="report-actions">
              <button *ngIf="reviewing?.id !== item.id" type="button" class="button button--secondary" [disabled]="!!reviewing || saving" (click)="openReview(item)">{{ item.status === 'OPEN' ? 'Review complaint' : 'Record decision' }}</button>
              <form *ngIf="reviewing?.id === item.id" class="review-form" (ngSubmit)="saveReview()">
                <label for="complaint-review-status">Update status</label>
                <select id="complaint-review-status" name="reviewStatus" [(ngModel)]="reviewStatus" [disabled]="saving">
                  <option *ngFor="let status of reviewOptions" [ngValue]="status">{{ statusLabel(status) }}</option>
                </select>
                <label for="complaint-response">Response to reporter {{ reviewStatus === 'IN_REVIEW' ? '(optional)' : '(required)' }}</label>
                <textarea id="complaint-response" name="reviewResponse" rows="3" maxlength="700" [(ngModel)]="reviewResponse" [disabled]="saving" placeholder="Explain the next step or final decision. This response is visible to the reporter."></textarea>
                <p *ngIf="reviewError" class="error" role="alert">{{ reviewError }}</p>
                <div class="form-foot"><button type="button" class="button button--secondary" (click)="closeReview()" [disabled]="saving">Cancel</button><button type="submit" class="button button--primary" [disabled]="saving || (reviewStatus !== 'IN_REVIEW' && !reviewResponse.trim())">{{ saving ? 'Saving…' : 'Save decision' }}</button></div>
              </form>
            </div>
          </article>
          <button *ngIf="nextBefore !== null" class="button button--secondary older" type="button" (click)="loadOlder()" [disabled]="busy || !!reviewing">Load older reports</button>
        </section>
      </ng-container>
    </main>
  `,
  styles: [`
    :host{display:block;color:#17352c} .complaint-page{width:min(100% - 40px,1020px);margin:40px auto 72px;display:grid;gap:22px}
    .complaint-heading{display:flex;align-items:center;justify-content:space-between;gap:20px}.complaint-heading .section-kicker{margin:0 0 6px;color:#648e79;font-weight:700;font-size:.8rem;text-transform:uppercase;letter-spacing:.12em}
    h1{font-size:clamp(27px,4vw,39px);line-height:1.15;letter-spacing:-.045em;margin:0 0 10px;font-weight:750}h2{font-size:1.2rem;margin:0 0 12px;font-weight:700}h3{font-size:1.05rem;margin:4px 0 5px;font-weight:700}
    p{margin:0;color:#53675e;line-height:1.55}.complaint-box{background:white;border:1px solid #e1e9e2;border-radius:18px;padding:24px;box-shadow:0 6px 24px #17352c08;min-width:0}.complaint-box>p+p{margin-top:10px}
    .muted{font-size:.83rem;color:#61796d}.report-form,.review-form{display:grid;gap:9px;margin-top:18px}.report-form label,.review-form label{font-size:.85rem;font-weight:700;margin-top:6px}
    select,textarea{width:100%;min-width:0;border:1px solid #d9e4dd;background:#fbfcfb;border-radius:10px;padding:11px 13px;font:inherit;color:#17352c;outline:none;box-sizing:border-box}select{min-height:46px}textarea{resize:vertical}select:focus,textarea:focus{border-color:#176b58;box-shadow:0 0 0 3px #176b5815}
    .form-foot,.history-heading,.report-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.form-foot{margin:5px 0;flex-wrap:wrap}.report-head{align-items:flex-start}.history-heading{margin-bottom:15px}.history-heading h2{margin:0}
    .status-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}.stat{border:1px solid #e0e8e3;border-radius:13px;padding:13px 15px;background:white;text-align:left;color:#526a5d;display:grid;gap:6px;font:inherit;cursor:pointer}.stat strong{font-size:1.6rem;color:#17352c}.stat span{font-size:.79rem;font-weight:650}.stat.active{border-color:#176b58;background:#e8f4ed;color:#176b58}.stat:disabled{opacity:.6;cursor:default}
    .report-card{display:grid;gap:12px;border:1px solid #e2e9e3;border-radius:14px;padding:18px;margin-top:12px}.report-head>div{min-width:0;overflow-wrap:anywhere}.ref{color:#618071;font-size:.75rem;font-weight:700}.status{font-size:.72rem;font-weight:700;padding:6px 9px;border-radius:999px;background:#edf1ef;white-space:nowrap}.status[data-status=OPEN]{background:#fff2d9;color:#775316}.status[data-status=IN_REVIEW]{background:#eaf0fc;color:#315896}.status[data-status=RESOLVED]{background:#def0e5;color:#176b58}.status[data-status=DISMISSED]{background:#e8eaed;color:#535e66}
    .description,.admin-response p{white-space:pre-wrap;overflow-wrap:anywhere;color:#29433a}.participant{font-size:.8rem;overflow-wrap:anywhere}.participant span{margin:0 4px}.admin-response{background:#f2f7f3;padding:12px 14px;border-radius:10px;display:grid;gap:6px;font-size:.85rem}.report-actions{border-top:1px solid #e8eee9;padding-top:12px}.report-actions>.button{width:fit-content}.review-form{margin-top:0}.error,.success{border-radius:10px;padding:10px 12px;font-size:.85rem}.error{color:#943e35;background:#fff0ed}.success{color:#1b654f;background:#e8f4ec}.empty{padding:20px;background:#f7faf8;border-radius:10px;text-align:center}.text-button{border:0;background:transparent;color:#176b58;font-weight:700;cursor:pointer}.older{margin-top:16px}.button{min-height:42px;padding:0 16px}
    @media(max-width:700px){.complaint-page{width:calc(100% - 28px);margin:24px auto 55px;gap:16px}.complaint-heading{align-items:flex-start;flex-direction:column}.complaint-box{padding:18px}.status-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.report-card{padding:14px}.report-head{flex-wrap:wrap}.stat{padding:11px}.button{font-size:.8rem}}
  `]
})
export class ComplaintCenterComponent implements OnInit, OnDestroy {
  readonly adminMode = this.route.snapshot.data['admin'] === true;
  readonly signedIn = !!localStorage.getItem('token');
  readonly categories = [
    {value:'SAFETY',label:'Safety concern'}, {value:'BEHAVIOUR',label:'Inappropriate behaviour'},
    {value:'BOOKING',label:'Booking or cancellation issue'}, {value:'FARE',label:'Fare dispute'}, {value:'OTHER',label:'Other'}
  ];
  readonly filters: {value: Filter;label: string}[] = [
    {value:'ALL',label:'All reports'}, {value:'OPEN',label:'Open'}, {value:'IN_REVIEW',label:'In review'},
    {value:'RESOLVED',label:'Resolved'}, {value:'DISMISSED',label:'Dismissed'}
  ];
  filter: Filter = 'OPEN';
  counts: Record<Status,number> = {OPEN:0,IN_REVIEW:0,RESOLVED:0,DISMISSED:0};
  bookings: BookingOption[] = [];
  reports: Report[] = [];
  bookingId: number | null = null;
  category = ''; description = '';
  bookingLoading = false; loading = false; saving = false;
  bookingError = ''; error = ''; submissionError = ''; success = ''; reviewError = ''; reviewSuccess = '';
  nextBefore: number | null = null;
  reviewing: Report | null = null;
  reviewStatus: Status = 'IN_REVIEW'; reviewResponse = '';
  private loadedOlder = false;
  private reportsLoading = false;
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  private readonly api = environment.apiUrl;
  constructor(private readonly route: ActivatedRoute,private readonly http: HttpClient) {}
  get busy(): boolean { return this.live.busy || this.saving; }
  get selectedBooking(): BookingOption | undefined { return this.bookings.find(b => b.bookingId === this.bookingId); }
  get reviewOptions(): Status[] { return this.reviewing?.status === 'OPEN' ? ['IN_REVIEW'] : ['RESOLVED','DISMISSED']; }
  ngOnInit(): void {
    if (!this.signedIn) return;
    if (!this.adminMode) this.loadBookings();
    this.loadReports(false);
    this.live.watch(this.destroy$,()=>{ if(!this.reviewing && !this.saving && !this.loadedOlder) this.loadReports(true); });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  private message(error: HttpErrorResponse,fallback:string):string {
    return typeof error.error?.message === 'string' ? error.error.message : fallback;
  }
  statusLabel(status: string): string { return this.filters.find(item=>item.value===status)?.label || status; }
  categoryLabel(category: string): string { return this.categories.find(item=>item.value===category)?.label || category; }
  countFor(filter: Filter): number { return filter==='ALL' ? Object.values(this.counts).reduce((a,b)=>a+b,0) : this.counts[filter]||0; }
  trackReport(_:number,item:Report):number { return item.id; }
  loadBookings(): void {
    if(this.bookingLoading) return;
    this.bookingLoading=true; this.bookingError='';
    const requested = Number(this.route.snapshot.queryParamMap.get('bookingId'));
    const params=Number.isSafeInteger(requested)&&requested>0 ? new HttpParams().set('bookingId',requested) : new HttpParams();
    this.live.track(this.http.get<BookingOption[]>(this.api+'/complaints/bookings',{params})).pipe(takeUntil(this.destroy$)).subscribe({
      next: bookings=>{ this.bookings=bookings; this.bookingLoading=false;
        if(requested>0 && bookings.some(b=>b.bookingId===requested) && this.bookingId===null) this.bookingId=requested; },
      error:error=>{ this.bookingLoading=false; this.bookingError=this.message(error,'Could not load your bookings.'); }
    });
  }
  private loadReports(silent:boolean,before?:number):void {
    if(this.reportsLoading || this.saving) return;
    this.reportsLoading=true;
    if(!silent){this.loading=true;this.error='';}
    let params=new HttpParams();
    if(this.adminMode) params=params.set('status',this.filter);
    if(before!==undefined) params=params.set('before',before);
    const url=this.api+(this.adminMode?'/admin/complaints':'/complaints');
    this.live.track(this.http.get<ReportPage>(url,{params})).pipe(takeUntil(this.destroy$)).subscribe({
      next:page=>{this.reportsLoading=false;this.loading=false;this.error='';this.reports=before!==undefined?[...this.reports,...page.items.filter(item=>!this.reports.some(r=>r.id===item.id))]:page.items;
        this.nextBefore=page.nextBefore; if(page.counts)this.counts=page.counts;},
      error:error=>{this.reportsLoading=false;this.loading=false;if(!silent)this.error=this.message(error,'Could not load reports.');}
    });
  }
  refresh():void { if(this.busy||this.reviewing)return;this.loadedOlder=false;this.loadReports(false);if(!this.adminMode&&!this.bookings.length)this.loadBookings(); }
  loadOlder():void { if(this.busy||this.nextBefore===null||this.reviewing)return;this.loadedOlder=true;this.loadReports(false,this.nextBefore); }
  setFilter(value:Filter):void { if(this.busy||this.reviewing||value===this.filter)return;this.filter=value;this.reports=[];this.nextBefore=null;this.loadedOlder=false;this.loadReports(false); }
  submit():void {
    if(this.adminMode||this.busy||!this.bookingId||!this.category||this.description.trim().length<10||this.description.trim().length>1000)return;
    this.saving=true;this.submissionError='';this.success='';
    this.live.track(this.http.post<Report>(this.api+'/complaints',{bookingId:this.bookingId,category:this.category,description:this.description.trim()})).pipe(takeUntil(this.destroy$)).subscribe({
      next:report=>{this.saving=false;this.description='';this.category='';this.bookingId=null;this.success='Report #'+report.id+' submitted. Track it under My reports.';this.loadedOlder=false;this.loadReports(false);},
      error:error=>{this.saving=false;this.submissionError=this.message(error,'Could not submit the report. Try again.');}
    });
  }
  openReview(item:Report):void {
    if(this.busy||!this.adminMode||!['OPEN','IN_REVIEW'].includes(item.status))return;
    this.reviewing=item;this.reviewStatus=item.status==='OPEN'?'IN_REVIEW':'RESOLVED';this.reviewResponse='';this.reviewError='';this.reviewSuccess='';
  }
  closeReview():void { if(!this.saving){this.reviewing=null;this.reviewResponse='';this.reviewError='';} }
  saveReview():void {
    const item=this.reviewing;
    if(!item||this.saving||!this.reviewOptions.includes(this.reviewStatus)||this.reviewResponse.length>700||(this.reviewStatus!=='IN_REVIEW'&&!this.reviewResponse.trim()))return;
    this.saving=true;this.reviewError='';
    this.live.track(this.http.patch<Report>(this.api+'/admin/complaints/'+item.id,{status:this.reviewStatus,response:this.reviewResponse.trim(),version:item.version})).pipe(takeUntil(this.destroy$)).subscribe({
      next:report=>{this.saving=false;this.closeReview();this.loadedOlder=false;this.reviewSuccess='Report #'+report.id+' updated to '+this.statusLabel(report.status)+'.';this.loadReports(false);},
      error:error=>{this.saving=false;this.reviewError=this.message(error,'Could not save the decision. Please refresh.');}
    });
  }
}
