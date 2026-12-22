import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AccountService } from '@app/service';
import { commonTestProviders } from '@app/testing/test-providers';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of } from 'rxjs';

import { ProfileComponent } from './profile.component';
import { AddEditComponent } from '../../users/add-edit/add-edit.component';

describe('ProfileComponent', () => {
  let component: ProfileComponent;
  let fixture: ComponentFixture<ProfileComponent>;
  let accountService: AccountService;
  let dialogService: DialogService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: commonTestProviders,
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    accountService = TestBed.inject(AccountService);
    dialogService = fixture.debugElement.injector.get(DialogService);
    jest.spyOn(accountService, 'getPasskeys').mockReturnValue(of([]));
  });

  it('zeigt die Passkey-Registrierung ohne einen automatisch geöffneten Dialog', async () => {
    const open = jest.spyOn(dialogService, 'open');
    const register = jest.spyOn(accountService, 'registerPasskey').mockResolvedValue({ message: 'Registriert' });
    fixture.detectChanges();

    expect(open).not.toHaveBeenCalled();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    const registerButton = buttons.find((button) => button.textContent?.includes('Passkey registrieren'));
    expect(registerButton).toBeDefined();
    registerButton!.click();
    await Promise.resolve();
    expect(register).toHaveBeenCalledTimes(1);
    expect(accountService.getPasskeys).toHaveBeenCalledTimes(2);
  });

  it('öffnet die Profilbearbeitung auf Wunsch und bleibt nach dem Schliessen auf der Profilseite', () => {
    const dialogRef = new DynamicDialogRef();
    const open = jest.spyOn(dialogService, 'open').mockReturnValue(dialogRef);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate');
    fixture.detectChanges();

    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    buttons.find((button) => button.textContent?.includes('Profil bearbeiten'))!.click();
    expect(open).toHaveBeenCalledWith(
      AddEditComponent,
      expect.objectContaining({ data: { user: accountService.userValue, withRole: false, withPwd: true }, modal: true }),
    );
    dialogRef.close();
    expect(navigate).not.toHaveBeenCalled();
    expect(component).toBeTruthy();
  });
});
