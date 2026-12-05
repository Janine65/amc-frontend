import {
  AfterViewInit,
  Component,
  DestroyRef,
  OnDestroy,
  inject,
  signal,
  ChangeDetectionStrategy
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BackendService } from '@app/service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';

@Component({
  selector: 'app-attachement-show',
  templateUrl: './attachement-show.component.html',
  styleUrls: ['./attachement-show.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [ButtonModule],
})
export class AttachementShowComponent implements AfterViewInit, OnDestroy {
  private backendService = inject(BackendService);
  config = inject(DynamicDialogConfig);
  ref = inject(DynamicDialogRef);
  private sanitizer = inject(DomSanitizer);
  private destroyRef = inject(DestroyRef);
  private messageService = inject(MessageService);

  receipt = '';
  year = '';
  readonly pdfFile = signal<SafeResourceUrl>('');
  readonly error = signal('');
  private documentBlobObjectUrl = '';

  constructor() {
    const config = this.config;

    this.receipt = config.data.receipt;
    this.year = config.data.year;
  }

  ngOnDestroy(): void {
    if (this.documentBlobObjectUrl) {
      URL.revokeObjectURL(this.documentBlobObjectUrl);
    }
  }

  ngAfterViewInit(): void {
    this.backendService.uploadAtt(this.receipt, this.year)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (file) => {
          this.documentBlobObjectUrl = URL.createObjectURL(file);
          this.pdfFile.set(
            this.sanitizer.bypassSecurityTrustResourceUrl(
              this.documentBlobObjectUrl,
            ),
          );
        },
        error: () => {
          const detail = 'Anhang konnte nicht geladen werden.';
          this.error.set(detail);
          this.messageService.add({ severity: 'error', summary: 'Anhang', detail });
        },
      });
  }
}
