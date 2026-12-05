import { ComponentFixture, TestBed } from '@angular/core/testing';
import { commonTestProviders } from '@app/testing/test-providers';
import { BackendService } from '@app/service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig } from 'primeng/dynamicdialog';
import { Subject } from 'rxjs';

import { AttachementShowComponent } from './attachement-show.component';

describe('AttachementShowComponent', () => {
  let component: AttachementShowComponent;
  let fixture: ComponentFixture<AttachementShowComponent>;
  let response: Subject<Blob>;
  let createObjectURL: jest.Mock;
  let revokeObjectURL: jest.Mock;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AttachementShowComponent],
      providers: commonTestProviders,
    }).compileComponents();

    TestBed.inject(DynamicDialogConfig).data = {
      receipt: 'receipt/journal-42.pdf',
      year: '2026',
    };
    response = new Subject<Blob>();
    jest.spyOn(TestBed.inject(BackendService), 'uploadAtt').mockReturnValue(response);
    createObjectURL = jest.fn().mockReturnValue('blob:https://example.test/attachment');
    revokeObjectURL = jest.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    fixture = TestBed.createComponent(AttachementShowComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('displays the downloaded PDF in an iframe and releases its URL on close', () => {
    const file = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    response.next(file);
    fixture.detectChanges();

    expect(TestBed.inject(BackendService).uploadAtt).toHaveBeenCalledWith(
      'receipt/journal-42.pdf', '2026',
    );
    expect(createObjectURL).toHaveBeenCalledWith(file);
    const iframe = fixture.nativeElement.querySelector('iframe');
    expect(iframe?.getAttribute('src')).toBe('blob:https://example.test/attachment');
    expect(fixture.nativeElement.querySelector('object')).toBeNull();

    fixture.destroy();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://example.test/attachment');
  });

  it('shows a meaningful message when downloading the attachment fails', () => {
    const notify = jest.spyOn(TestBed.inject(MessageService), 'add');
    response.error(new Error('OK'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent)
      .toContain('Anhang konnte nicht geladen werden.');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('iframe')).toBeNull();
  });

  it('cancels a pending download when the dialog is destroyed', () => {
    fixture.destroy();
    expect(response.observed).toBe(false);
    response.next(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});
