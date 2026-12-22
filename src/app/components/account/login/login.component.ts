import {
  ChangeDetectionStrategy,
  Component,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { last } from 'rxjs/operators';
import { AccountService, AlertService } from '@app/service';
import { AlertType } from '@app/models';
import { MessageService } from 'primeng/api';
import { CrInputPartial } from '../../shared/input-validation/input.partial';
import { InputDirective } from '../../shared/input-validation/input.directive';
import { Bind } from 'primeng/bind';
import { InputText } from 'primeng/inputtext';
import { PasswordDirective } from 'primeng/password';
import { ButtonDirective } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import qrcode from 'qrcode-generator';

interface TurnstileApi {
  render(element: HTMLElement, options: {
    sitekey: string;
    action: string;
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }): string;
  reset(id: string): void;
  remove(id: string): void;
}

declare global {
  interface Window { turnstile?: TurnstileApi; }
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
  providers: [MessageService],
  imports: [
    FormsModule,
    ReactiveFormsModule,
    CrInputPartial,
    InputDirective,
    Bind,
    InputText,
    PasswordDirective,
    ButtonDirective,
    Ripple,
  ],
})
export class LoginComponent implements OnInit, AfterViewInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private accountService = inject(AccountService);
  private alertService = inject(AlertService);
  private fb = inject(FormBuilder);

  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly stage = signal<'credentials' | 'email' | 'setup' | 'totp' | 'backup'>('credentials');
  readonly turnstileToken = signal('');
  readonly turnstileError = signal('');
  readonly secret = signal('');
  readonly qrCodeUrl = signal('');
  readonly qrCodeError = signal('');
  readonly backupCodes = signal<string[]>([]);
  @ViewChild('turnstileWidget') private widgetElement!: ElementRef<HTMLElement>;
  private widgetId?: string;
  private challenge = '';
  private destroyed = false;
  fg: FormGroup;

  ngOnInit() {
    this.fg = this.fb.group({
      email: [''],
      password: [''],
      code: [''],
    });
    return;
  }

  ngAfterViewInit() {
    this.accountService.turnstileKey().subscribe({
      next: ({ site_key }) => {
        const render = () => {
          if (this.destroyed) return;
          if (!window.turnstile) {
            this.turnstileError.set('Sicherheitsprüfung nicht verfügbar. Bitte Seite neu laden.');
            return;
          }
          this.widgetId = window.turnstile.render(this.widgetElement.nativeElement, {
            sitekey: site_key,
            action: 'login',
            callback: (token) => this.turnstileToken.set(token),
            'expired-callback': () => this.turnstileToken.set(''),
            'error-callback': () => {
              this.turnstileToken.set('');
              this.turnstileError.set('Sicherheitsprüfung nicht verfügbar. Bitte Seite neu laden.');
            },
          });
        };
        if (window.turnstile) {
          render();
        } else {
          const script = document.createElement('script');
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          script.async = true;
          script.onload = render;
          script.onerror = () => this.turnstileError.set('Sicherheitsprüfung nicht verfügbar. Bitte Seite neu laden.');
          document.head.appendChild(script);
        }
      },
      error: () => this.turnstileError.set('Sicherheitsprüfung nicht verfügbar. Bitte später erneut versuchen.'),
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    if (this.widgetId) window.turnstile?.remove(this.widgetId);
  }

  onReset() {
    // reset alerts on submit
    this.alertService.clear();
    const email = this.fg.get('email').value.trim();
    if (!email) {
      this.alertService.alert({
        autoClose: false,
        fade: false,
        type: AlertType.Error,
        message: 'Email nicht ausgefüllt',
        keepAfterRouteChange: false,
      });
      return;
    }

    const token = this.turnstileToken();
    if (!token || this.loading()) return;
    this.submitted.set(true);
    this.loading.set(true);
    this.accountService
      .requestPasswordReset(email, token)
      .pipe(last())
      .subscribe({
        next: () => {
          this.alertService.alert({
            autoClose: false,
            fade: false,
            type: AlertType.Success,
            message: 'Falls ein Konto existiert, wurde ein Link zum Zurücksetzen versendet.',
            keepAfterRouteChange: false,
          });
          this.resetTurnstile();
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.resetTurnstile();
          this.alertService.error(error instanceof Error && error.message ? error.message : 'Anfrage fehlgeschlagen.');
          this.loading.set(false);
        },
      });
  }

  onSubmit() {
    this.alertService.clear();
    if (this.loading() || (this.stage() === 'credentials' && this.fg.invalid)) return;
    if (this.stage() !== 'credentials' && !this.fg.get('code').value.trim()) return;
    this.submitted.set(true);
    this.loading.set(true);
    if (this.stage() === 'credentials') {
      const token = this.turnstileToken();
      if (!token) {
        this.loading.set(false);
        return;
      }
      this.accountService
        .login(this.fg.get('email').value, this.fg.get('password').value, token)
        .pipe(last())
        .subscribe({
          next: async (result) => {
            this.fg.get('password').setValue('');
            this.resetTurnstile();
            if ('cookie' in result) {
              await this.finish();
            } else {
              this.challenge = result.challenge;
              this.stage.set(result.stage);
            }
            this.loading.set(false);
          },
          error: (error) => {
            this.resetTurnstile();
            this.alertService.error(error);
            this.loading.set(false);
          },
        });
      return;
    }
    if (this.stage() === 'backup') {
      this.loading.set(false);
      return;
    }
    this.accountService.verifyLogin(this.challenge, this.fg.get('code').value.trim()).pipe(last()).subscribe({
      next: async (result) => {
        this.fg.get('code').setValue('');
        this.qrCodeUrl.set('');
        this.qrCodeError.set('');
        if ('stage' in result) {
          this.stage.set(result.stage);
          this.secret.set(result.secret ?? '');
          if (result.stage === 'setup') {
            try {
              if (!result.uri) throw new Error('Missing authenticator URI');
              const qr = qrcode(0, 'M');
              qr.addData(result.uri);
              qr.make();
              this.qrCodeUrl.set(qr.createDataURL(4));
            } catch {
              this.qrCodeError.set('QR-Code konnte nicht erstellt werden. Bitte den Schlüssel manuell eingeben.');
            }
          }
        } else if (result.backup_codes?.length) {
          this.backupCodes.set(result.backup_codes);
          this.secret.set('');
          this.stage.set('backup');
        } else {
          await this.finish();
        }
        this.loading.set(false);
      },
      error: (error) => {
        this.alertService.error(error);
        this.loading.set(false);
      },
    });
  }

  async onPasskeyLogin() {
    this.alertService.clear();
    if (this.loading()) return;
    this.loading.set(true);
    try {
      await this.accountService.loginWithPasskey();
      await this.finish();
    } catch (error) {
      this.alertService.error(error instanceof Error ? error.message : 'Passkey-Anmeldung fehlgeschlagen.');
    } finally {
      this.loading.set(false);
    }
  }

  restart() {
    this.challenge = '';
    this.secret.set('');
    this.qrCodeUrl.set('');
    this.qrCodeError.set('');
    this.fg.get('code').setValue('');
    this.stage.set('credentials');
    this.resetTurnstile();
  }

  async finish() {
    this.backupCodes.set([]);
    this.secret.set('');
    this.qrCodeUrl.set('');
    this.qrCodeError.set('');
    const returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/';
    await this.router.navigateByUrl(returnUrl);
  }

  private resetTurnstile() {
    this.turnstileToken.set('');
    if (this.widgetId) {
      window.turnstile?.reset(this.widgetId);
    }
  }
}
