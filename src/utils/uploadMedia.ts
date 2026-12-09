import type { FileAttachment, TelegramMediaKind } from '../types';

export interface UploadMediaOptions {
  file: File;
  mediaKind: TelegramMediaKind;
  dcId?: number;
  fileId?: string;
  token?: string | null;
  onProgress?: (percent: number) => void;
}

export function uploadMediaWithProgress(opts: UploadMediaOptions): Promise<FileAttachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files/upload', true);

    const mime = opts.file.type || 'application/octet-stream';
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(opts.file.name));
    xhr.setRequestHeader('x-media-kind', opts.mediaKind);
    xhr.setRequestHeader('x-mime-type', mime);
    xhr.setRequestHeader('x-dc-id', String(opts.dcId ?? 2));
    if (opts.fileId) {
      xhr.setRequestHeader('x-file-id', opts.fileId);
    }
    if (opts.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${opts.token}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0 && opts.onProgress) {
        opts.onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          opts.onProgress?.(100);
          resolve(JSON.parse(xhr.responseText) as FileAttachment);
        } catch {
          reject(new Error('Invalid upload response'));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText) as { error?: string };
          reject(new Error(err.error || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(opts.file);
  });
}
