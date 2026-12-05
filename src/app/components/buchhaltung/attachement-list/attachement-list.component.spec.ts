import { ComponentFixture, TestBed } from '@angular/core/testing';
import { commonTestProviders } from '@app/testing/test-providers';
import { BackendService } from '@app/service';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogConfig } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';

import { AttachementListComponent } from './attachement-list.component';

describe('AttachementListComponent', () => {
  let component: AttachementListComponent;
  let fixture: ComponentFixture<AttachementListComponent>;
  let response: Subject<Blob>;
  let tab: {
    closed: boolean;
    opener: Window | null;
    document: Document;
    location: { replace: jest.Mock };
    close: jest.Mock;
  };
  let openTab: jest.SpyInstance;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AttachementListComponent],
      providers: [
        ...commonTestProviders,
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: { journalid: 0, jahr: 2026, type: '', editable: false },
          },
        },
      ],
    }).compileComponents();

    jest.useFakeTimers();
    response = new Subject<Blob>();
    jest.spyOn(TestBed.inject(BackendService), 'getAllAttachment')
      .mockReturnValue(of({ data: [], message: '', type: 'info' }));
    jest.spyOn(TestBed.inject(BackendService), 'uploadAtt').mockReturnValue(response);
    tab = {
      closed: false,
      opener: window,
      document: document.implementation.createHTMLDocument(),
      location: { replace: jest.fn() },
      close: jest.fn(),
    };
    openTab = jest.spyOn(window, 'open').mockReturnValue(tab as Window);
    URL.createObjectURL = jest.fn().mockReturnValue('blob:https://example.test/attachment');
    URL.revokeObjectURL = jest.fn();

    fixture = TestBed.createComponent(AttachementListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    jest.spyOn(window, 'setInterval');
    jest.spyOn(window, 'clearInterval');
  });

  afterEach(() => {
    fixture.destroy();
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens a tab immediately and navigates to the PDF without a preview dialog', () => {
    const openDialog = jest.spyOn(fixture.debugElement.injector.get(DialogService), 'open');
    component.show({ receipt: 'receipt/journal-42.pdf' });

    expect(openTab).toHaveBeenCalledWith('about:blank', '_blank');
    expect(tab.opener).toBeNull();
    expect(tab.document.body.textContent).toContain('Anhang wird geladen');
    expect(openDialog).not.toHaveBeenCalled();
    expect(TestBed.inject(BackendService).uploadAtt)
      .toHaveBeenCalledWith('receipt/journal-42.pdf', '2026');
    expect(tab.location.replace).not.toHaveBeenCalled();

    const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    response.next(pdf);
    response.complete();
    expect(URL.createObjectURL).toHaveBeenCalledWith(pdf);
    expect(tab.location.replace).toHaveBeenCalledWith('blob:https://example.test/attachment');
    expect(openTab).toHaveBeenCalledTimes(1);
    const timer = jest.mocked(window.setInterval).mock.results[0].value;

    fixture.destroy();
    jest.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    tab.closed = true;
    jest.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:https://example.test/attachment');
    expect(window.clearInterval).toHaveBeenCalledWith(timer);
    jest.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('reports a blocked popup without requesting the PDF', () => {
    openTab.mockReturnValue(null);
    const notify = jest.spyOn(TestBed.inject(MessageService), 'add');
    component.show({ receipt: 'receipt/journal-42.pdf' });
    expect(TestBed.inject(BackendService).uploadAtt).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: expect.stringContaining('Popups'),
    }));
  });

  it('closes the empty tab and reports a download failure', () => {
    const notify = jest.spyOn(TestBed.inject(MessageService), 'add');
    component.show({ receipt: 'receipt/journal-42.pdf' });
    response.error(new Error('OK'));
    expect(tab.close).toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: 'Anhang konnte nicht geladen werden.',
    }));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(window.setInterval).not.toHaveBeenCalled();
  });

  it('does not reopen a tab closed while the PDF is downloading', () => {
    component.show({ receipt: 'receipt/journal-42.pdf' });
    tab.closed = true;
    response.next(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(tab.location.replace).not.toHaveBeenCalled();
    expect(openTab).toHaveBeenCalledTimes(1);
    expect(window.setInterval).not.toHaveBeenCalled();
  });

  it('reports an attachment without a filename without opening a tab', () => {
    const notify = jest.spyOn(TestBed.inject(MessageService), 'add');
    component.show({});
    expect(openTab).not.toHaveBeenCalled();
    expect(TestBed.inject(BackendService).uploadAtt).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });
});
