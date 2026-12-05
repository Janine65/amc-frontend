/* eslint-disable @typescript-eslint/no-this-alias */
import { Component, NgZone, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Receipt } from '@model/datatypes';
import { BackendService } from '@app/service';
import {
  TableOptions,
  TableToolbar,
} from '@shared/basetable/basetable.component';
import {
  ConfirmationService,
  MessageService,
} from 'primeng/api';
import {
  DynamicDialogConfig,
  DynamicDialogRef,
} from 'primeng/dynamicdialog';
import { DecimalPipe } from '@angular/common';
import { BaseTableComponent } from '../../shared/basetable/basetable.component';
import { Bind } from 'primeng/bind';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { ButtonDirective } from 'primeng/button';

@Component({
  selector: 'app-attachement-list',
  templateUrl: './attachement-list.component.html',
  styleUrls: ['./attachement-list.component.scss'],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BaseTableComponent,
    Bind,
    ConfirmDialog,
    Dialog,
    FormsModule,
    InputText,
    ButtonDirective,
  ],
})
export class AttachementListComponent {
  private backendService = inject(BackendService);
  ref = inject(DynamicDialogRef);
  config = inject(DynamicDialogConfig);
  private zone = inject(NgZone);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);

  journalid: number;
  jahr: number;
  readonly lstReceipts = signal<Receipt[]>([]);
  configType = '';

  loading = true;
  readonly cols = signal<TableOptions[]>([]);
  readonly toolbar = signal<TableToolbar[]>([]);
  visible = false;
  selAtt: Receipt = {};

  constructor() {
    const config = this.config;

    this.journalid = config.data.journalid;
    this.jahr = config.data.jahr;
    this.configType = config.data.type;

    const cols: TableOptions[] = [
      {
        field: 'receipt',
        header: 'Attachement',
        format: false,
        sortable: true,
        filtering: false,
        filter: undefined,
      },
      {
        field: 'bezeichnung',
        header: 'Beschreibung',
        format: false,
        sortable: true,
        filtering: false,
        filter: undefined,
      },
    ];
    this.cols.set(cols);

    const toolbar: TableToolbar[] = [
      {
        label: 'Schliessen',
        btnClass: 'p-button-secondary p-button-outlined',
        clickfnc: this.back,
        disabledNoSelection: false,
        disabledWhenEmpty: false,
        icon: '',
        isDefault: false,
        roleNeeded: '',
        isEditFunc: false,
      },
      {
        label: 'Anzeigen',
        btnClass: 'p-button-primary p-button-outlined',
        clickfnc: this.show,
        disabledNoSelection: true,
        disabledWhenEmpty: true,
        icon: '',
        isDefault: true,
        roleNeeded: '',
        isEditFunc: false,
      },
    ];

    if (config.data.editable) {
      toolbar.push(
        {
          label: 'Ändern',
          btnClass: 'p-button-secondary p-button-outlined',
          clickfnc: this.edit,
          disabledNoSelection: true,
          disabledWhenEmpty: true,
          icon: '',
          isDefault: false,
          roleNeeded: 'admin',
          isEditFunc: true,
        },
        {
          label: 'Löschen',
          btnClass: 'p-button-secondary p-button-outlined p-button-danger',
          clickfnc: this.del,
          disabledNoSelection: true,
          disabledWhenEmpty: true,
          icon: '',
          isDefault: false,
          roleNeeded: 'admin',
          isEditFunc: false,
        },
      );
    }
    if (this.configType == 'one' && this.journalid) {
      this.backendService.getAttachment(this.journalid).subscribe((list) => {
        this.lstReceipts.set(list.data as Receipt[]);
      });
    } else {
      this.backendService
        .getAllAttachment(this.jahr, this.journalid)
        .subscribe((list) => {
          const receipts = list.data as Receipt[];
          receipts.forEach(
            (att) => (att.cntjournal = att.journal_receipt.length),
          );
          this.lstReceipts.set(receipts);
          this.cols.set([
            ...this.cols(),
            {
              field: 'cntjournal',
              header: 'Anzahl Journaleinträge',
              format: false,
              sortable: true,
              filtering: false,
              filter: undefined,
              pipe: DecimalPipe,
              args: '1.0-0',
            },
          ]);
        });
      if (this.configType == 'add' && this.journalid) {
        if (config.data.editable) {
          toolbar.splice(3, 1);
          toolbar.push({
            label: 'Hinzufügen',
            btnClass: 'p-button-secondary p-button-outlined',
            clickfnc: this.addAtt,
            disabledNoSelection: true,
            disabledWhenEmpty: true,
            icon: '',
            isDefault: false,
            roleNeeded: 'admin',
            isEditFunc: false,
          });
        }
      }
    }
    this.toolbar.set(toolbar);
  }

  show = (selRec?: Receipt) => {
    if (!selRec) return;
    if (!selRec.receipt) {
      this.messageService.add({
        severity: 'error',
        summary: 'Anhang',
        detail: 'Der Anhang hat keinen Dateinamen.',
      });
      return;
    }

    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      this.messageService.add({
        severity: 'error',
        summary: 'Anhang',
        detail: 'Bitte Popups für diese Seite erlauben, um den Anhang anzuzeigen.',
      });
      return;
    }
    tab.opener = null;
    tab.document.title = 'Anhang';
    tab.document.body.textContent = 'Anhang wird geladen ...';

    this.backendService.uploadAtt(selRec.receipt, this.jahr.toFixed()).subscribe({
      next: (file) => {
        if (tab.closed) return;
        const url = URL.createObjectURL(file);
        tab.location.replace(url);
        // Keep the URL valid for the PDF viewer until its tab is closed.
        this.zone.runOutsideAngular(() => {
          const timer = window.setInterval(() => {
            if (tab.closed) {
              URL.revokeObjectURL(url);
              window.clearInterval(timer);
            }
          }, 1000);
        });
      },
      error: () => {
        tab.close();
        this.messageService.add({
          severity: 'error',
          summary: 'Anhang',
          detail: 'Anhang konnte nicht geladen werden.',
        });
      },
    });
  };

  addAtt = (selRec?: Receipt) => {
    const thisRef = this;
    if (selRec) {
      thisRef.backendService.addAtt(this.journalid, [selRec]).subscribe({
        next: () => {
          thisRef.lstReceipts.set(
            thisRef.lstReceipts().filter((rec) => rec.id !== selRec.id),
          );
        },
      });
    }
  };

  edit = (selRec?: Receipt) => {
    const thisRef = this;
    if (selRec) {
      thisRef.selAtt = selRec;
      thisRef.visible = true;
    }
  };

  editAttBez() {
    this.visible = false;
    this.backendService.updReceipt(this.selAtt).subscribe({
      next: () => {
        const list = [...this.lstReceipts()];
        const ind = list.findIndex((rec) => rec.id === this.selAtt.id);
        if (ind >= 0) list[ind].bezeichnung = this.selAtt.bezeichnung;
        this.lstReceipts.set(list);
        this.selAtt = {};
      },
    });
  }

  del = (selRec?: Receipt) => {
    const thisRef = this;
    if (selRec) {
      if (this.configType == 'one') {
        thisRef.backendService.delAtt(this.journalid, selRec).subscribe({
          next: () => {
            thisRef.lstReceipts.set(
              thisRef.lstReceipts().filter((rec) => rec.id !== selRec.id),
            );
          },
        });
      } else {
        if (selRec.cntjournal && selRec.cntjournal > 0) {
          thisRef.confirmationService.confirm({
            message:
              'Es gibt Journaleinträge, die dieses Attachment verwenden. Bist du sicher, dass du dieses endgültig löschen willst?',
            accept: () => {
              thisRef.backendService.delReceipt(selRec).subscribe({
                next: () => {
                  thisRef.lstReceipts.set(
                    thisRef.lstReceipts().filter((r) => r !== selRec),
                  );
                  thisRef.messageService.add({
                    summary: 'Attachment löschen',
                    detail: 'Das Attachment wurde gelöscht',
                    severity: 'info',
                    sticky: false,
                  });
                },
              });
            },
          });
        } else {
          thisRef.backendService.delReceipt(selRec).subscribe({
            next: () => {
              thisRef.lstReceipts.set(
                thisRef.lstReceipts().filter((r) => r !== selRec),
              );
              thisRef.messageService.add({
                summary: 'Attachment löschen',
                detail: 'Das Attachment wurde gelöscht',
                severity: 'info',
                sticky: false,
              });
            },
          });
        }
      }
    }
  };
  back = () => {
    this.ref.close();
  };
}
