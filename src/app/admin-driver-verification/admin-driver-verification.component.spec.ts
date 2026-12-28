import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AdminDriverVerificationComponent, DriverApplication } from './admin-driver-verification.component';
import { environment } from 'src/environments/environment';

describe('Admin driver verification', () => {
  const base = environment.apiUrl + '/admin/drivers';
  const row: DriverApplication = { userId: 7, fullname: 'Test Driver', dlNumber: 'DEMO-ONLY',
    status: 'PENDING', submittedAt: '2026-12-28T08:00:00', hasDocument: true,
    reviewedAt: null, reviewedBy: null, rejectionReason: null, version: 2 };
  let c: AdminDriverVerificationComponent;
  let http: HttpTestingController;
  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
    TestBed.configureTestingModule({imports: [AdminDriverVerificationComponent, HttpClientTestingModule, RouterTestingModule]});
    c = TestBed.createComponent(AdminDriverVerificationComponent).componentInstance;
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); localStorage.clear(); });
  function load(): void {
    c.ngOnInit();
    http.expectOne(r => r.url === base && r.params.get('status') === 'PENDING')
      .flush({content: [row], totalElements: 1, totalPages: 1});
  }
  it('shows only a pending queue initially and respects a forbidden response', () => {
    c.ngOnInit();
    http.expectOne(r => r.url === base && r.params.get('status') === 'PENDING')
      .flush({}, {status: 403, statusText: 'Forbidden'});
    expect(c.forbidden).toBeTrue();
    expect(c.rows).toEqual([]);
  });
  it('requires a reviewed image and sends version for approval', () => {
    load();
    c.openReview(row);
    http.expectOne(r => r.url === base + '/7/document' && r.params.get('version') === '2')
      .flush(new Blob(['test'], {type: 'image/png'}));
    c.decide('APPROVED');
    http.expectNone(base + '/7/verify');
    c.documentLoaded = true;
    c.reviewed = true;
    c.decide('APPROVED');
    const request = http.expectOne(base + '/7/verify');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({decision: 'APPROVED', reason: null, version: 2});
    request.flush({status: 'APPROVED', eligible: true});
    http.expectOne(r => r.url === base).flush({content: [], totalElements: 0, totalPages: 0});
    expect(c.selected).toBeUndefined();
  });
  it('requires a rejection reason and refreshes stale versions', () => {
    load();
    c.openReview({...row, hasDocument: false});
    c.decide('REJECTED');
    http.expectNone(base + '/7/verify');
    c.reason = '  Photo is not legible.  ';
    c.decide('REJECTED');
    const req = http.expectOne(base + '/7/verify');
    expect(req.request.body).toEqual({decision: 'REJECTED', reason: 'Photo is not legible.', version: 2});
    req.flush({}, {status: 409, statusText: 'Conflict'});
    http.expectOne(r => r.url === base).flush({content: [], totalElements: 0, totalPages: 0});
    expect(c.notice).toContain('Application changed');
  });
});
