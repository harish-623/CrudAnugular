import { PageRefresh } from '../page-refresh';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css']
})
export class ProfileComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly live = new PageRefresh();
  private profileId = '';
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }


  user: any = {};
  noResultsMessage: string = '';
  selectedFile: File | null = null;
  userImageUrl: string = '';
  isEditable: boolean = false;
  loading: boolean = true;
  showToast = false;
  toastMessage = '';
  toastType: 'success' | 'error' = 'success';

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private router: Router
    // private profileService: ProfileService
  ) { }

  ngOnInit(): void {
    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe(params => {
      const username = localStorage.getItem('driverId') || params['driverId'];
      if (username) {
        this.profileId = username;
        this.fetchUserProfile(username);
        // this.loadUserImage();


      } else {
        this.noResultsMessage = 'No username provided.';
        this.loading = false;
      }
    });
    this.live.watch(this.destroy$, () => {
      if (this.profileId && !this.loading && !this.isEditable) this.fetchUserProfile(this.profileId, true);
    });
  }

  goHome() {
    this.router.navigate(['/home']);
  }



  onFileSelected(event: any) {
    this.selectedFile = event.target.files[0];
    if (this.selectedFile) {
      this.uploadImage();
    }
  }

  uploadImage() {
    if (this.loading) return;

    if (!this.selectedFile) {
      alert('Please select an image first!');
      return;
    }

    const userId = localStorage.getItem('driverId');
    if (!userId) {
      alert("User ID missing — please login again.");
      return;
    }

    this.loading = true;

    const formData = new FormData();
    formData.append('image', this.selectedFile);

    this.http.post(`${environment.apiUrl}/user/${userId}/upload-image`, formData)
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: (res: any) => {
          this.loading = false;


          this.showSuccess("✅ Image uploaded successfully!")

          // this.loadUserImage();  // refresh image from backend
        },
        error: (err) => {
          this.loading = false;
          console.error("❌ Error uploading image:", err);

          if (err.status === 413) {
            // alert("Image size too large. Please upload a smaller image.");
            this.showError("Image size too large. Please upload a smaller image.")
          } else {
            this.showError("Failed to upload image. Try again.");
          }
        }
      });
  }


  showSuccess(message: string) {
    this.toastMessage = message;
    this.toastType = 'success';
    this.showToast = true;

    setTimeout(() => {
      this.showToast = false;
    }, 3000);
  }

  showError(message: string) {
    this.toastMessage = message;
    this.toastType = 'error';
    this.showToast = true;

    setTimeout(() => {
      this.showToast = false;
    }, 3000);
  }


  // loadUserImage() {
  //   const userId = localStorage.getItem("driverId")



  //   const imgApi = `${environment.apiUrl}/user/${userId}/profile-image-base64`;

  //   this.http.get(imgApi, { responseType: 'text' }).subscribe({
  //     next: (dataUri) => {
  //       if (dataUri && dataUri.startsWith("data")) {
  //         this.user.imageUrl = dataUri;
  //         localStorage.setItem('imageUrl', this.user.imageUrl)  // set base64 image
  //       } else {
  //         this.user.imageUrl = 'assets/default-user.jpg'; // fallback
  //       }
  //     },
  //     error: (err) => {
  //       console.error("Image fetch error:", err);
  //       this.user.imageUrl = 'assets/default-user.jpg';
  //     }
  //   });
  // }




  enableEdit() {
    this.isEditable = true;
  }

  updateUser() {
    if (this.loading || this.live.busy) return;
    const userId = localStorage.getItem('driverId');
    const payload = {
      fullname: this.user.fullname,
      phonenumber: this.user.phonenumber,
      age: this.user.age,
      emergencyContact: this.user.emergencyContact,
      profileImage: this.user.profileImage
    };
    const apiUrl = `${environment.apiUrl}/update/${userId}`;
    this.loading = true;
    this.http.put(apiUrl, payload)
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: (res) => {
          this.loading = false;
          this.showSuccess('Profile updated successfully.');
          this.isEditable = false;
          this.fetchUserProfile(this.profileId);
        },
        error: (err) => {
          console.error("Update failed:", err);
          // alert("Failed to update profile.");
          this.showError("Failed to update profile.")
          this.loading = false;
        }
      });



  }




  fetchUserProfile(id: string, silent = false): void {
    if (this.live.busy) return;
    if (!silent) this.loading = true;
    const apiUrl = `${environment.apiUrl}/profileRetrive?id=${id}`;
    this.live.track(this.http.get<any[]>(apiUrl)).pipe(takeUntil(this.destroy$)).subscribe(
      (response) => {
        if (silent && (this.isEditable || this.loading)) return;
        this.loading = false;

        if (response && response.length > 0) {
          const data = response[0];
          this.noResultsMessage = '';
          this.user = {
            name: data.username,
            age: data.age,
            phone: data.phonenumber,
            phonenumber: data.phonenumber,
            fullname: data.fullname,
            email: data.email,
            emergencyContact: data.emergencyContact,


            // fullname=data.fullname,
            imageUrl: 'assets/default-user.jpg',
            description: 'Passionate traveler and ride enthusiast!',
            ridesBooked: 12,
            ridesTraveled: 9
          };

        } else if (!silent) {
          this.user = null;
          this.noResultsMessage = 'No profile found for this user.';
        }
      },
      (error) => {
        if (silent) return;
        this.loading = false;
        console.error('Error fetching user profile:', error);
        this.noResultsMessage = 'Error fetching user profile.';
      }
    );
  }

}
