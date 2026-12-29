import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth.service';
import { ChatMessage, ChatService } from './chat.service';

@Component({
  selector: 'app-floating-support',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './floating-support.component.html',
  styleUrls: ['./floating-support.component.css']
})
export class FloatingSupportComponent implements OnInit, OnDestroy {
  @ViewChild('floatingChatWindow') floatingChatWindow?: ElementRef<HTMLDivElement>;
  signedIn = false;
  sosOpen = false;
  sosSending = false;
  sosMessage = '';
  sosFailed = false;
  chatOpen = false;
  chatLoading = false;
  chatPrompt = '';
  private readonly welcome: ChatMessage = { role: 'assistant', text: "Hi, I'm Vyro Assist. Ask me about rides, safety, or your bookings." };
  chatMessages: ChatMessage[] = [this.welcome];
  private sessionId = 'guest';
  private authSubscription?: Subscription;
  private chatRequest?: Subscription;
  private sosRequest?: Subscription;
  private generation = 0;
  private scrollTimer?: ReturnType<typeof setTimeout>;

  constructor(private auth: AuthService, private chat: ChatService, private http: HttpClient, private router: Router) {}

  ngOnInit(): void {
    this.authSubscription = this.auth.isLoggedIn$.subscribe(signedIn => {
      // Session identity changes must never leave another user's chat or alert visible.
      this.generation++;
      this.chatRequest?.unsubscribe();
      this.sosRequest?.unsubscribe();
      this.signedIn = signedIn && !!localStorage.getItem('token');
      this.sessionId = this.signedIn ? this.chat.getChatUserId() : 'guest';
      this.chatOpen = false;
      this.chatPrompt = '';
      this.chatLoading = false;
      this.sosOpen = false;
      this.sosSending = false;
      this.sosMessage = '';
      this.loadHistory();
    });
  }

  toggleSOS(): void {
    this.sosOpen = !this.sosOpen;
    if (this.sosOpen) this.chatOpen = false;
  }

  sendSOS(): void {
    const token = localStorage.getItem('token');
    if (!this.signedIn || !token || !this.sosOpen || this.sosSending) return;
    const nativeLocation = (window as Window & { vyroDeviceLocation?: () => Promise<{ latitude: number; longitude: number }> }).vyroDeviceLocation;
    if (!nativeLocation && !navigator.geolocation) {
      this.sosMessage = 'Location is unavailable in this browser.';
      this.sosFailed = true;
      return;
    }
    this.sosSending = true;
    this.sosFailed = false;
    this.sosMessage = 'Getting your current location…';
    const generation = this.generation;
    const activeSession = () => this.generation === generation && localStorage.getItem('token') === token;
    const onPosition = (position: { latitude: number; longitude: number }) => {
      if (!activeSession()) return;
      this.sosMessage = 'Sending emergency alert…';
      // Server uses authenticated user's configured emergency contact.
      this.sosRequest = this.http.post(environment.apiUrl + '/alert', {
        latitude: position.latitude,
        longitude: position.longitude
      }, { responseType: 'text' }).subscribe({
        next: message => {
          if (!activeSession()) return;
          this.sosSending = false;
          this.sosMessage = message || 'Emergency alert sent.';
        },
        error: error => {
          if (!activeSession()) return;
          this.sosSending = false;
          this.sosFailed = true;
          this.sosMessage = typeof error.error === 'string' && error.status === 400
            ? error.error : 'Unable to send the alert. Check your connection and emergency contact.';
        }
      });
    };
    const onLocationError = () => {
      if (!activeSession()) return;
      this.sosSending = false;
      this.sosFailed = true;
      this.sosMessage = 'Unable to access your location. Check location permissions and try again.';
    };
    if (nativeLocation) {
      nativeLocation().then(onPosition, onLocationError);
    } else {
      navigator.geolocation.getCurrentPosition(p => onPosition(p.coords), onLocationError,
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    }
  }

  toggleChat(): void {
    this.chatOpen = !this.chatOpen;
    if (this.chatOpen) {
      this.sosOpen = false;
      if (!this.chatLoading) this.loadHistory();
      this.scrollToLatest();
    }
  }

  closeChat(): void { this.chatOpen = false; }

  sendChat(): void {
    const text = this.chatPrompt.trim();
    if (!text || this.chatLoading) return;
    const generation = this.generation;
    const id = this.sessionId;
    this.appendMessage({ role: 'user', text }, id);
    this.chatPrompt = '';
    this.chatLoading = true;
    this.chatRequest = this.chat.sendPrompt(text).subscribe({
      next: response => {
        if (generation !== this.generation) return;
        this.appendMessage({ role: 'assistant', text: response?.ai_response || 'No response from assistant.' }, id);
        this.chatLoading = false;
      },
      error: () => {
        if (generation !== this.generation) return;
        this.appendMessage({ role: 'assistant', text: 'Unable to reach the chat service. Please try again later.' }, id);
        this.chatLoading = false;
      }
    });
  }

  private appendMessage(message: ChatMessage, id: string): void {
    this.chatMessages = [...this.chatMessages, message];
    this.chat.addLocalMessage(message, id);
    this.scrollToLatest();
  }

  private loadHistory(): void {
    const messages = this.chat.loadLocalHistory(this.sessionId);
    this.chatMessages = messages.length ? messages : [this.welcome];
    this.scrollToLatest();
  }

  clearChatHistory(): void {
    if (this.chatLoading) return;
    this.chat.clearLocalHistory(this.sessionId);
    this.chatMessages = [this.welcome];
  }

  formatMessageText(text: string): string { return this.chat.formatMessageText(text); }
  openSupportChat(): void { this.closeChat(); this.router.navigate(['/support-chat']); }

  private scrollToLatest(): void {
    if (this.scrollTimer) clearTimeout(this.scrollTimer);
    this.scrollTimer = setTimeout(() => {
      const node = this.floatingChatWindow?.nativeElement;
      if (node) node.scrollTop = node.scrollHeight;
    });
  }

  ngOnDestroy(): void {
    this.generation++;
    this.authSubscription?.unsubscribe();
    this.chatRequest?.unsubscribe();
    this.sosRequest?.unsubscribe();
    if (this.scrollTimer) clearTimeout(this.scrollTimer);
  }
}
