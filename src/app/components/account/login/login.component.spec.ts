import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';

import { commonTestProviders } from '@app/testing/test-providers';
import { LoginComponent } from './login.component';
import { AccountService, AlertService } from '@app/service';
import { AlertType, User } from '@app/models';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let accountService: AccountService;
  let alertService: AlertService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        ...commonTestProviders,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParams: { returnUrl: '/dashboard' } } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    accountService = TestBed.inject(AccountService);
    alertService = TestBed.inject(AlertService);
    router = TestBed.inject(Router);
    jest.spyOn(accountService, 'turnstileKey').mockReturnValue(NEVER);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(component.loading()).toBe(false);
    expect(component.submitted()).toBe(false);
    expect(component.fg.get('email')?.value).toBe('');
    expect(component.fg.get('password')?.value).toBe('');
  });

  describe('onSubmit()', () => {
    it('navigiert nach erfolgreichem Login auf returnUrl', async () => {
      const loginSpy = jest.spyOn(accountService, 'login').mockReturnValue(of({
        data: new User(), cookie: { accessToken: 'token' }, backup_codes: null,
      }));
      const navSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      component.fg.patchValue({ email: 'a@b.c', password: 'pw' });
      // Directives im Template setzen ggf. Errors – für den Logik-Test überschreiben wir das
      component.fg.setErrors(null);
      Object.defineProperty(component.fg, 'invalid', { get: () => false, configurable: true });
      component.turnstileToken.set('turnstile');
      component.onSubmit();

      expect(loginSpy).toHaveBeenCalledWith('a@b.c', 'pw', 'turnstile');
      expect(component.submitted()).toBe(true);
      await Promise.resolve();
      expect(navSpy).toHaveBeenCalledWith('/dashboard');
    });

    it('zeigt Fehler und setzt loading zurück, wenn Login fehlschlägt', () => {
      const err = new Error('nope');
      jest.spyOn(accountService, 'login').mockReturnValue(throwError(() => err));
      const errorSpy = jest.spyOn(alertService, 'error').mockImplementation(() => undefined);

      component.fg.patchValue({ email: 'x@y.z', password: 'bad' });
      Object.defineProperty(component.fg, 'invalid', { get: () => false, configurable: true });
      component.turnstileToken.set('turnstile');
      component.onSubmit();

      expect(errorSpy).toHaveBeenCalledWith(err);
      expect(component.loading()).toBe(false);
    });

    it('ruft alertService.clear() beim Submit', () => {
      const clearSpy = jest.spyOn(alertService, 'clear').mockImplementation(() => undefined);
      jest.spyOn(accountService, 'login').mockReturnValue(of({
        data: new User(), cookie: { accessToken: 'token' }, backup_codes: null,
      }));
      jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      Object.defineProperty(component.fg, 'invalid', { get: () => false, configurable: true });
      component.onSubmit();
      expect(clearSpy).toHaveBeenCalled();
    });

    it('verlangt Turnstile und zeigt bei der Ersteinrichtung die Wiederherstellungscodes', () => {
      const login = jest.spyOn(accountService, 'login').mockReturnValue(of({ stage: 'email', challenge: 'challenge' }));
      const verify = jest.spyOn(accountService, 'verifyLogin');
      Object.defineProperty(component.fg, 'invalid', { get: () => false, configurable: true });
      component.onSubmit();
      expect(login).not.toHaveBeenCalled();
      component.turnstileToken.set('turnstile');
      component.onSubmit();
      expect(component.stage()).toBe('email');
      verify.mockReturnValueOnce(of({
        stage: 'setup', challenge: 'challenge', secret: 'SECRET',
        uri: 'otpauth://totp/AMC:test%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=AMC',
      }));
      component.fg.patchValue({ code: '12345678' });
      component.onSubmit();
      expect(component.stage()).toBe('setup');
      expect(component.secret()).toBe('SECRET');
      fixture.detectChanges();
      const image: HTMLImageElement = fixture.nativeElement.querySelector('.mfa-qr');
      expect(image.getAttribute('src')).toMatch(/^data:image\/gif;base64,/);
      expect(component.qrCodeError()).toBe('');
      verify.mockReturnValueOnce(of({ data: new User(), cookie: { accessToken: 'token' }, backup_codes: ['backup'] }));
      component.fg.patchValue({ code: '123456' });
      component.onSubmit();
      expect(component.stage()).toBe('backup');
      expect(component.backupCodes()).toEqual(['backup']);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.mfa-qr')).toBeNull();
      expect(component.qrCodeUrl()).toBe('');
    });

    it('zeigt bei fehlender QR-URI den manuellen Schlüssel und einen Fehler', () => {
      jest.spyOn(accountService, 'verifyLogin').mockReturnValue(of({
        stage: 'setup', challenge: 'challenge', secret: 'SECRET',
      }));
      component.stage.set('email');
      component.fg.patchValue({ code: '12345678' });
      component.onSubmit();
      fixture.detectChanges();
      expect(component.secret()).toBe('SECRET');
      expect(fixture.nativeElement.querySelector('.mfa-qr')).toBeNull();
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('QR-Code konnte nicht erstellt werden');
      expect(component.loading()).toBe(false);
      component.restart();
      expect(component.qrCodeError()).toBe('');
      expect(component.secret()).toBe('');
    });
  });

  describe('onReset()', () => {
    it('warnt bei leerem Email-Feld und fordert keinen Reset an', () => {
      const alertSpy = jest.spyOn(alertService, 'alert').mockImplementation(() => undefined);
      const newPwSpy = jest.spyOn(accountService, 'requestPasswordReset');

      component.onReset();

      expect(alertSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: AlertType.Error, message: 'Email nicht ausgefüllt' }),
      );
      expect(newPwSpy).not.toHaveBeenCalled();
    });

    it('fordert mit Turnstile einen Link an und zeigt eine neutrale Meldung', () => {
      const newPwSpy = jest
        .spyOn(accountService, 'requestPasswordReset')
        .mockReturnValue(of({ data: {}, message: 'ok', type: 'ok' }));
      const alertSpy = jest.spyOn(alertService, 'alert').mockImplementation(() => undefined);

      component.fg.patchValue({ email: 'x@y.z' });
      component.onReset();
      expect(newPwSpy).not.toHaveBeenCalled();
      component.turnstileToken.set('challenge');
      component.onReset();

      expect(newPwSpy).toHaveBeenCalledWith('x@y.z', 'challenge');
      expect(alertSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: AlertType.Success, message: expect.stringContaining('Falls ein Konto existiert') }),
      );
      expect(component.turnstileToken()).toBe('');
      expect(component.loading()).toBe(false);
    });

    it('setzt bei Fehler die Sicherheitsprüfung und den Ladezustand zurück', () => {
      const error = new Error('nicht verfügbar');
      jest.spyOn(accountService, 'requestPasswordReset').mockReturnValue(throwError(() => error));
      const errorSpy = jest.spyOn(alertService, 'error').mockImplementation(() => undefined);
      component.fg.patchValue({ email: 'x@y.z' });
      component.turnstileToken.set('challenge');
      component.onReset();
      expect(errorSpy).toHaveBeenCalledWith(error.message);
      expect(component.turnstileToken()).toBe('');
      expect(component.loading()).toBe(false);
    });
  });
});
