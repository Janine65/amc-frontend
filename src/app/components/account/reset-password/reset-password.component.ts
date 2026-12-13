import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';

import { AccountService } from '@app/service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, ButtonDirective, InputText],
  template: `
    <div class="surface-card p-4 shadow border-round w-full lg:w-1/3">
      <h1>Passwort zurücksetzen</h1>
      @if (completed()) {
        <p>Das Passwort wurde geändert. Bitte melde dich erneut an.</p>
        <a routerLink="/account/login">Zur Anmeldung</a>
      } @else if (!hasToken()) {
        <p role="alert">Der Link ist ungültig. Bitte fordere einen neuen Link an.</p>
        <a routerLink="/account/login">Zur Anmeldung</a>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()">
          <label for="new-password">Neues Passwort</label>
          <input id="new-password" pInputText type="password" formControlName="password"
            autocomplete="new-password" class="w-full mb-3" />
          <label for="confirm-password">Passwort wiederholen</label>
          <input id="confirm-password" pInputText type="password" formControlName="confirmation"
            autocomplete="new-password" class="w-full mb-3" />
          <p>Mindestens 8 Zeichen, keine Leerzeichen und höchstens 72 UTF-8-Bytes.</p>
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <button pButton type="submit" [disabled]="loading()">Passwort speichern</button>
        </form>
      }
    </div>
  `,
})
export class ResetPasswordComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly accountService = inject(AccountService);
  private token = this.route.snapshot.fragment ?? '';

  readonly loading = signal(false);
  readonly completed = signal(false);
  readonly hasToken = signal(/^[A-Za-z0-9_-]{43}$/.test(this.token));
  readonly error = signal('');
  readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    confirmation: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  constructor() {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }

  submit() {
    if (this.loading() || !this.hasToken()) return;
    const { password, confirmation } = this.form.getRawValue();
    const characters = Array.from(password);
    if (this.form.invalid || characters.length < 8 || /\s/u.test(password)
      || characters.some((character) => character.charCodeAt(0) >= 28 && character.charCodeAt(0) <= 31)
      || new TextEncoder().encode(password).length > 72) {
      this.error.set('Bitte ein gültiges Passwort eingeben.');
      return;
    }
    if (password !== confirmation) {
      this.error.set('Die Passwörter stimmen nicht überein.');
      return;
    }
    this.error.set('');
    this.loading.set(true);
    this.accountService.confirmPasswordReset(this.token, password).subscribe({
      next: () => {
        this.token = '';
        this.form.reset();
        this.completed.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Der Link ist ungültig oder abgelaufen, oder das Passwort konnte nicht gespeichert werden.');
        this.loading.set(false);
      },
    });
  }
}
