import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HomepageComponent } from './homepage.component';
import { RevealDirective } from '../reveal.directive';
import { environment } from 'src/environments/environment';

describe('HomepageComponent', () => {
  let fixture: ComponentFixture<HomepageComponent>;
  let requests: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule, FormsModule],
      declarations: [HomepageComponent, RevealDirective]
    });
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HomepageComponent);
  });

  afterEach(() => {
    requests.verify();
    localStorage.clear();
  });

  it('always shows Publish a ride, including to signed-out visitors', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')?.textContent).toContain('Publish a ride');
  });

  it('recognizes a token-based session without a stored username', () => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('driverId', '7');
    fixture.detectChanges();
    expect(fixture.componentInstance.isLoggedIn).toBeTrue();
    requests.expectOne(environment.apiUrl + '/user/7/profile-image-base64').flush('');
    expect(fixture.nativeElement.querySelector('a[href="/publish-ride"]')).not.toBeNull();
  });
});
