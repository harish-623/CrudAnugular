import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { DriverRegistrationComponent } from './driver-registration.component';
import { environment } from 'src/environments/environment';

describe('DriverRegistrationComponent', () => {
  let c: DriverRegistrationComponent;
  let fixture: ComponentFixture<DriverRegistrationComponent>;
  let http: HttpTestingController;
  const url = environment.apiUrl + '/driverprofile/register';

  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('driverId', '7');
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, ReactiveFormsModule, RouterTestingModule],
      declarations: [DriverRegistrationComponent]
    });
    fixture = TestBed.createComponent(DriverRegistrationComponent);
    c = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); localStorage.clear(); });

  it('requires a document and sends multipart without client-controlled owner or status', () => {
    c.driverForm.controls.dlNumber.setValue('DEMO-ONLY');
    c.submit();
    http.expectNone(url);
    c.document = new File(['test'], 'test.png', {type: 'image/png'});
    c.submit();
    c.submit();
    const req = http.expectOne(url);
    expect(req.request.body.get('dlNumber')).toBe('DEMO-ONLY');
    expect(req.request.body.get('document')).toBeTruthy();
    expect(req.request.body.get('userId')).toBeNull();
    expect(req.request.body.get('dlVerified')).toBeNull();
    req.flush({status: 'PENDING', eligible: false});
    expect(c.submitted).toBeTrue();
    expect(c.document).toBeUndefined();
  });
});
