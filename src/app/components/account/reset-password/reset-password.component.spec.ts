import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AccountService } from '@app/service';
import { commonTestProviders } from '@app/testing/test-providers';
import { ResetPasswordComponent } from './reset-password.component';

describe('ResetPasswordComponent', () => {
  let component: ResetPasswordComponent;
  let fixture: ComponentFixture<ResetPasswordComponent>;
  let accountService: AccountService;
  const token = 'a'.repeat(43);

  beforeEach(async () => {
    window.history.replaceState({}, '', `/#${token}`);
    await TestBed.configureTestingModule({
      imports: [ResetPasswordComponent],
      providers: [
        ...commonTestProviders,
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: token } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ResetPasswordComponent);
    component = fixture.componentInstance;
    accountService = TestBed.inject(AccountService);
    fixture.detectChanges();
  });

  it('entfernt das Token aus der Adresszeile und prüft das Passwort', () => {
    const reset = jest.spyOn(accountService, 'confirmPasswordReset');
    expect(window.location.hash).toBe('');
    component.form.setValue({ password: 'short', confirmation: 'short' });
    component.submit();
    expect(reset).not.toHaveBeenCalled();
    component.form.setValue({ password: 'valid-password', confirmation: 'different' });
    component.submit();
    expect(component.error()).toContain('stimmen nicht');
    expect(reset).not.toHaveBeenCalled();
    component.form.setValue({ password: '😀'.repeat(7), confirmation: '😀'.repeat(7) });
    component.submit();
    expect(reset).not.toHaveBeenCalled();
    component.form.setValue({ password: 'ä'.repeat(37), confirmation: 'ä'.repeat(37) });
    component.submit();
    expect(reset).not.toHaveBeenCalled();
  });

  it('bestätigt das Passwort und löscht das Formular', () => {
    const reset = jest.spyOn(accountService, 'confirmPasswordReset')
      .mockReturnValue(of({ data: null, message: '', type: 'info' }));
    component.form.setValue({ password: 'valid-password', confirmation: 'valid-password' });
    component.submit();
    expect(reset).toHaveBeenCalledWith(token, 'valid-password');
    expect(component.completed()).toBe(true);
    expect(component.form.getRawValue()).toEqual({ password: '', confirmation: '' });
  });

  it('zeigt einen Fehler, wenn die Bestätigung fehlschlägt', () => {
    jest.spyOn(accountService, 'confirmPasswordReset').mockReturnValue(throwError(() => new Error('failed')));
    component.form.setValue({ password: 'valid-password', confirmation: 'valid-password' });
    component.submit();
    expect(component.completed()).toBe(false);
    expect(component.loading()).toBe(false);
    expect(component.error()).toContain('ungültig oder abgelaufen');
  });
});
