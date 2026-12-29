import { Component, HostBinding, HostListener, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Subscription } from 'rxjs';
import { environment } from '../environments/environment';
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'my-login-app';
  @HostBinding('class.mobile-app') mobileApp = environment.mobile;
  @HostBinding('class.mobile-traveler') get mobileTraveler(): boolean {
    return this.mobileApp && this.isLoggedIn && !this.isAdmin;
  }
  currentYear = new Date().getFullYear();
  navigationOpen = false;
  openDropdown: 'driving' | 'account' | null = null;
  private navigationSubscription?: Subscription;
  private authSubscription?: Subscription;

  constructor(
    private router: Router,
    private authService: AuthService
  ) { }

  showProfile = false;
  isLoggedIn = false;
  get isAdmin(): boolean {
    return this.isLoggedIn && localStorage.getItem('role') === 'ADMIN';
  }
  id = '';
  driverId = '';

  ngOnInit() {
    this.authSubscription = this.authService.isLoggedIn$.subscribe(status => {
      this.isLoggedIn = status;
      this.closeNavigation();
    });
    this.navigationSubscription = this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) this.closeNavigation();
    });
    this.id = localStorage.getItem('id') || '';
    this.driverId = localStorage.getItem('driverId') || '';
  }

  ngOnDestroy() {
    this.authSubscription?.unsubscribe();
    this.navigationSubscription?.unsubscribe();
  }

  toggleNavigation() {
    this.navigationOpen = !this.navigationOpen;
    this.openDropdown = null;
  }

  toggleDropdown(dropdown: 'driving' | 'account'): void {
    this.openDropdown = this.openDropdown === dropdown ? null : dropdown;
  }

  closeNavigation() {
    this.navigationOpen = false;
    this.openDropdown = null;
  }

  isCurrentRoute(path: string): boolean {
    const current = this.router.url.split(/[?#]/)[0];
    return current === path || current.startsWith(path + '/');
  }

  get isDrivingRoute(): boolean {
    return ['/my-publish-rides', '/approve-request', '/view-details', '/start-ride']
      .some(path => this.isCurrentRoute(path));
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('.site-header')) this.closeNavigation();
    else if (!target.closest('.nav-dropdown')) this.openDropdown = null;
  }

  @HostListener('document:focusin', ['$event'])
  onDocumentFocus(event: FocusEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (this.openDropdown && !target.closest('#' + this.openDropdown + '-dropdown')) {
      this.openDropdown = null;
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (this.openDropdown) {
      const trigger = document.getElementById(this.openDropdown + '-trigger');
      this.openDropdown = null;
      trigger?.focus();
      event.preventDefault();
    } else if (this.navigationOpen) {
      this.closeNavigation();
      document.getElementById('site-menu-toggle')?.focus();
      event.preventDefault();
    }
  }

  goToProfile() {
    this.closeNavigation();
    const driverId = localStorage.getItem('driverId');

    if (!driverId) {
      alert('Session expired. Please login again.');
      this.router.navigate(['/login']);
      return;
    }

    this.router.navigate(['/profile'], {
      queryParams: { driverId }
    });
  }

  goToMyRides() {
    this.closeNavigation();
    const driverId = localStorage.getItem('driverId');

    if (!driverId) {
      alert('Session expired. Please login again.');
      this.router.navigate(['/login']);
      return;
    }

    this.router.navigate(['/my-rides'], {
      queryParams: { driverId }
    });
  }

  logout() {
    this.closeNavigation();
    localStorage.clear();
    this.isLoggedIn = false;
    this.authService.setLoggedIn(false);
    this.router.navigate(['/login']);
  }
}
