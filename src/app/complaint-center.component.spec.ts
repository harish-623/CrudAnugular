import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { ComplaintCenterComponent } from './complaint-center.component';
import { environment } from '../environments/environment';

describe('Complaint center',()=>{
  const api=environment.apiUrl;
  const booking={bookingId:7,from:'Hyderabad',to:'Bengaluru',date:'2027-01-01',status:'BOOKED',otherName:'Test driver',role:'PASSENGER'};
  const report={id:4,bookingId:7,category:'SAFETY',description:'A valid test concern',status:'OPEN',response:null,version:0,
    createdAt:'2027-01-01T00:00:00Z',updatedAt:'2027-01-01T00:00:00Z',from:'Hyderabad',to:'Bengaluru',date:'2027-01-01'};
  let component:ComplaintCenterComponent;
  let http:HttpTestingController;
  function setup(admin:boolean,signedIn=true):void {
    if(signedIn)localStorage.setItem('token','local-test-token');
    TestBed.configureTestingModule({
      imports:[ComplaintCenterComponent,HttpClientTestingModule,RouterTestingModule],
      providers:[{provide:ActivatedRoute,useValue:{snapshot:{data:{admin},queryParamMap:convertToParamMap({bookingId:'7'})}}}]
    });
    component=TestBed.createComponent(ComplaintCenterComponent).componentInstance;
    http=TestBed.inject(HttpTestingController);
    component.ngOnInit();
  }
  afterEach(()=>{http?.verify();component?.ngOnDestroy();localStorage.clear();});
  it('does not load private data for a guest',()=>{
    setup(false,false);
    http.expectNone(api+'/complaints');
    http.expectNone(api+'/complaints/bookings');
  });
  it('selects an owned booking and submits a private report',()=>{
    setup(false);
    http.expectOne(r=>r.url===api+'/complaints/bookings'&&r.params.get('bookingId')==='7').flush([booking]);
    http.expectOne(api+'/complaints').flush({items:[],nextBefore:null});
    expect(component.bookingId).toBe(7);
    component.category='SAFETY';component.description='too short';
    component.submit();http.expectNone(api+'/complaints');
    component.description='  A valid test concern  ';
    component.submit();component.submit();
    const req=http.expectOne(api+'/complaints');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({bookingId:7,category:'SAFETY',description:'A valid test concern'});
    req.flush(report);
    http.expectOne(api+'/complaints').flush({items:[report],nextBefore:null});
    expect(component.success).toContain('Report #4');
    expect(component.reports.length).toBe(1);
  });
  it('requires a final response and sends the current version from the admin queue',()=>{
    setup(true);
    http.expectOne(r=>r.url===api+'/admin/complaints'&&r.params.get('status')==='OPEN').flush({items:[report],nextBefore:null});
    component.openReview(component.reports[0]);
    expect(component.reviewOptions).toEqual(['IN_REVIEW']);
    component.saveReview();
    const req=http.expectOne(api+'/admin/complaints/4');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({status:'IN_REVIEW',response:'',version:0});
    req.flush({...report,status:'IN_REVIEW',version:1});
    http.expectOne(r=>r.url===api+'/admin/complaints').flush({items:[],nextBefore:null});
    component.setFilter('IN_REVIEW');
    http.expectOne(r=>r.url===api+'/admin/complaints'&&r.params.get('status')==='IN_REVIEW').flush({items:[{...report,status:'IN_REVIEW',version:1}],nextBefore:null});
    component.openReview(component.reports[0]);
    component.saveReview();http.expectNone(api+'/admin/complaints/4');
    component.reviewResponse='Reviewed the concern.';
    component.saveReview();
    const final=http.expectOne(api+'/admin/complaints/4');
    expect(final.request.body).toEqual({status:'RESOLVED',response:'Reviewed the concern.',version:1});
    final.flush({...report,status:'RESOLVED',version:2});
    http.expectOne(r=>r.url===api+'/admin/complaints').flush({items:[],nextBefore:null});
    expect(component.reviewSuccess).toContain('Resolved');
  });
});
