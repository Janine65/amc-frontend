 
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom, timer } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '@environments/environment';
import { User } from '@app/models';
import { RetData } from './backend.service';
import { LayoutService } from './app.layout.service';

export interface RetDataUser extends RetData {
  cookie: { accessToken: string; refreshToken: string };
}

export interface LoginChallenge {
  stage: 'email' | 'setup' | 'totp';
  challenge: string;
  secret?: string | null;
  uri?: string | null;
}

export interface VerifiedLogin {
  data: User;
  cookie: { accessToken: string };
  backup_codes: string[] | null;
}

interface PasskeyCredentialData {
  id: string;
  rawId: string;
  type: string;
  response: Record<string, string | string[] | null>;
  authenticatorAttachment?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AccountService {
  private router = inject(Router);
  private http = inject(HttpClient);
  private layoutService = inject(LayoutService);

  private _userSubject: BehaviorSubject<User> = new BehaviorSubject(new User());
  public get userSubject(): BehaviorSubject<User> {
    return this._userSubject;
  }
  private apiUrl: string;
  private header!: HttpHeaders;

  constructor() {
    this.header = new HttpHeaders({
      'Access-Control-Allow-Origin': environment.apiUrlSelf,
      'Access-Control-Allow-Methods': 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers':
        'Access-Control-Allow-Headers,Access-Control-Allow-Methods,Access-Control-Allow-Origin, Origin, X-Requested-With, Content-Type, Accept, Authorization',
      'Content-Type': 'application/json',
    });
    this.apiUrl = environment.apiUrl;
    const user = sessionStorage.getItem('user');
    if (user) {
      this._userSubject.next(JSON.parse(user));
    }
    timer(0, 1 * 60000).subscribe({
      next: () => this.refresh(),
    });
  }

  public get userValue(): User {
    return this._userSubject.value;
  }

  isLogged(): boolean {
    return this._userSubject && this.userValue.id > 0;
  }

  turnstileKey() {
    return this.http.get<{ site_key: string }>(`${this.apiUrl}/auth/turnstile`);
  }

  login(email: string, password: string, turnstileToken: string) {
    return this.http.post<LoginChallenge | VerifiedLogin>(`${this.apiUrl}/auth/login`, {
      email, password, turnstile_token: turnstileToken,
    }).pipe(map((result) => {
      if ('cookie' in result) this.saveUser(result.data, result.cookie);
      return result;
    }));
  }

  verifyLogin(challenge: string, code: string) {
    return this.http
      .post<LoginChallenge | VerifiedLogin>(`${this.apiUrl}/auth/verify`, { challenge, code })
      .pipe(
        map((retData) => {
          if ('cookie' in retData) this.saveUser(retData.data, retData.cookie);
          return retData;
        }),
      );
  }

  private b64urlToBuffer(value: string): ArrayBuffer {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(base64 + padding), (char) => char.charCodeAt(0));
    return bytes.buffer;
  }

  private bufferToB64url(value: ArrayBuffer): string {
    const bytes = new Uint8Array(value);
    let binary = '';
    bytes.forEach((byte) => binary += String.fromCharCode(byte));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private passkeyCredentialData(credential: PublicKeyCredential): PasskeyCredentialData {
    const response = credential.response as AuthenticatorAttestationResponse & AuthenticatorAssertionResponse;
    const attestation = response as AuthenticatorAttestationResponse;
    const assertion = response as AuthenticatorAssertionResponse;
    return {
      id: credential.id,
      rawId: this.bufferToB64url(credential.rawId),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment,
      response: attestation.attestationObject
        ? {
            clientDataJSON: this.bufferToB64url(attestation.clientDataJSON),
            attestationObject: this.bufferToB64url(attestation.attestationObject),
            transports: attestation.getTransports?.() ?? [],
          }
        : {
            clientDataJSON: this.bufferToB64url(assertion.clientDataJSON),
            authenticatorData: this.bufferToB64url(assertion.authenticatorData),
            signature: this.bufferToB64url(assertion.signature),
            userHandle: assertion.userHandle ? this.bufferToB64url(assertion.userHandle) : null,
          },
    };
  }

  async registerPasskey(): Promise<{ message: string }> {
    if (!window.PublicKeyCredential) throw new Error('Passkeys werden von diesem Browser nicht unterstützt.');
    const options = await firstValueFrom(this.http.post<Record<string, unknown>>(`${this.apiUrl}/auth/passkey/register/options`, {}));
    const challenge = options['challenge'] as string;
    const publicKey = options as unknown as PublicKeyCredentialCreationOptions;
    publicKey.challenge = this.b64urlToBuffer(publicKey.challenge as unknown as string);
    publicKey.user.id = this.b64urlToBuffer(publicKey.user.id as unknown as string);
    publicKey.excludeCredentials = (publicKey.excludeCredentials ?? []).map((item) => ({
      ...item,
      id: this.b64urlToBuffer(item.id as unknown as string),
    }));
    const credential = await navigator.credentials.create({ publicKey }) as PublicKeyCredential | null;
    if (!credential) throw new Error('Die Passkey-Erstellung wurde abgebrochen.');
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.apiUrl}/auth/passkey/register/verify`, {
        challenge,
        credential: this.passkeyCredentialData(credential),
      }),
    );
  }

  async loginWithPasskey(): Promise<VerifiedLogin> {
    if (!window.PublicKeyCredential) throw new Error('Passkeys werden von diesem Browser nicht unterstützt.');
    const options = await firstValueFrom(this.http.post<Record<string, unknown>>(`${this.apiUrl}/auth/passkey/login/options`, {}));
    const challenge = options['challenge'] as string;
    const publicKey = options as unknown as PublicKeyCredentialRequestOptions;
    publicKey.challenge = this.b64urlToBuffer(challenge);
    publicKey.allowCredentials = (publicKey.allowCredentials ?? []).map((item) => ({
      ...item,
      id: this.b64urlToBuffer(item.id as unknown as string),
    }));
    const credential = await navigator.credentials.get({ publicKey }) as PublicKeyCredential | null;
    if (!credential) throw new Error('Die Passkey-Anmeldung wurde abgebrochen.');
    const result = await firstValueFrom(
      this.http.post<VerifiedLogin>(`${this.apiUrl}/auth/passkey/login/verify`, {
        challenge,
        credential: this.passkeyCredentialData(credential),
      }),
    );
    this.saveUser(result.data, result.cookie);
    return result;
  }

  getPasskeys() {
    return this.http.get<Array<{ id: number; name: string | null; createdAt: string }>>(
      `${this.apiUrl}/auth/passkeys`,
    );
  }

  deletePasskey(id: number) {
    return this.http.delete<{ deleted: boolean }>(`${this.apiUrl}/auth/passkeys/${id}`);
  }

  async refresh() {
    if (this.isLogged()) {
      const mins =
        (new Date().getTime() - this.layoutService.userActiveSince.getTime()) /
        1000 /
        60;
      if (mins > 30 && mins < 60) {
        this.http
          .get<RetDataUser>(`${this.apiUrl}/auth/refreshToken`, {
            headers: this.header,
          })
          .subscribe({
            next: (retData) => {
              this.saveUser(retData.data as User, retData.cookie);
              return this.userValue;
            },
          });
      } else if (mins > 60) {
        await this.logout();
      }
    }
  }

  private saveUser(user: User, cookie: { accessToken: string }) {
    user.token = cookie.accessToken;
    // store user details and jwt token in session storage to keep user logged in between page refreshes
    sessionStorage.setItem('user', JSON.stringify(user));
    this._userSubject.next(user);
    this.layoutService.userActiveSince = new Date();
  }

  async logout() {
    // remove user from session storage and set current user to null
    sessionStorage.removeItem('user');
    this._userSubject?.next(new User());
    await this.router.navigate(['/']);
  }

  register(user: User) {
    const body = JSON.stringify(user);
    return this.http.post<RetData>(`${this.apiUrl}/user`, body, {
      headers: this.header,
    });
  }

  getAll() {
    return this.http.get<RetData>(`${this.apiUrl}/user`, {
      headers: this.header,
    });
  }

  getById(id: number) {
    return this.http.get<RetData>(`${this.apiUrl}/user/${id}`, {
      headers: this.header,
    });
  }

  update(id: number, params: Partial<User>) {
    return this.http
      .patch(`${this.apiUrl}/user/${id}`, params, { headers: this.header })
      .pipe(
        map((x) => {
          // update stored user if the logged in user updated their own record
          if (id == this.userValue.id) {
            // update session storage
            const user = { ...this.userValue, ...params };
            sessionStorage.setItem('user', JSON.stringify(user));

            // publish updated user to subscribers
            this._userSubject?.next(user);
          }
          return x;
        }),
      );
  }

  requestPasswordReset(email: string, turnstileToken: string) {
    return this.http.post<RetData>(`${this.apiUrl}/auth/password-reset/request`, {
      email, turnstile_token: turnstileToken,
    });
  }

  confirmPasswordReset(token: string, password: string) {
    return this.http.post<RetData>(`${this.apiUrl}/auth/password-reset/confirm`, { token, password });
  }

  requestUserPasswordReset(id: number) {
    return this.http.post<RetData>(`${this.apiUrl}/user/${id}/password-reset`, {});
  }

  delete(id: number) {
    return this.http
      .delete(`${this.apiUrl}/user/${id}`, { headers: this.header })
      .pipe(
        map((x) => {
          // auto logout if the logged in user deleted their own record
          if (id == this.userValue.id) {
            this.logout();
          }
          return x;
        }),
      );
  }
}
