import { Component, OnInit, inject, ChangeDetectionStrategy, signal } from '@angular/core';
import { AccountService } from '@app/service';
import { DialogService } from 'primeng/dynamicdialog';
import { AddEditComponent } from '../../users/add-edit/add-edit.component';
import { Router } from '@angular/router';
import { ButtonDirective } from 'primeng/button';
import { AlertService } from '@app/service';
import { AlertType } from '@app/models';

@Component({
    selector: 'app-profile',
    template: `
      <div class="surface-card p-4 shadow border-round">
        <h2>Passkeys</h2>
        @for (passkey of passkeys(); track passkey.id) {
          <div class="flex items-center justify-content-between mb-2">
            <span>{{ passkey.name || 'Passkey' }}</span>
            <button pButton type="button" severity="danger" [outlined]="true" (click)="deletePasskey(passkey.id)">Entfernen</button>
          </div>
        } @empty {
          <p>Noch kein Passkey registriert.</p>
        }
        <button pButton type="button" [disabled]="loading()" (click)="registerPasskey()">
          <i class="pi pi-key mr-2"></i>Passkey registrieren
        </button>
      </div>
    `,
    styleUrls: ['./profile.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    providers: [DialogService],
    imports: [ButtonDirective]
})
export class ProfileComponent implements OnInit {
  private accountService = inject(AccountService);
  private router = inject(Router);
  private dialogService = inject(DialogService);
  private alertService = inject(AlertService);
  readonly passkeys = signal<Array<{ id: number; name: string | null; createdAt: string }>>([]);
  readonly loading = signal(false);


     ngOnInit(): void {
      this.loadPasskeys();
      const dialogRef = this.dialogService.open(AddEditComponent, {
        data: {
          user: this.accountService.userValue,
          withRole: false,
          withPwd: true
        },
        header: 'User ändern',
        width: '70%',
        height: '70%',
        resizable: true, 
        modal: true, 
        maximizable: true, 
        draggable: true
      });
      dialogRef.onClose.subscribe(() => {
        this.router.navigate(['/']);
      });      
     }

  loadPasskeys() {
    this.accountService.getPasskeys().subscribe({
      next: (passkeys) => this.passkeys.set(passkeys),
      error: (error: unknown) => this.alertService.error(error instanceof Error ? error.message : 'Passkeys konnten nicht geladen werden.'),
    });
  }

  async registerPasskey() {
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const result = await this.accountService.registerPasskey();
      this.alertService.alert({
        type: AlertType.Success,
        message: result.message,
        autoClose: true,
        keepAfterRouteChange: false,
        fade: false,
      });
      this.loadPasskeys();
    } catch (error) {
      this.alertService.error(error instanceof Error ? error.message : 'Passkey konnte nicht registriert werden.');
    } finally {
      this.loading.set(false);
    }
  }

  deletePasskey(id: number) {
    this.accountService.deletePasskey(id).subscribe({
      next: () => this.passkeys.set(this.passkeys().filter((item) => item.id !== id)),
      error: (error: unknown) => this.alertService.error(error instanceof Error ? error.message : 'Passkey konnte nicht entfernt werden.'),
    });
  }
}
