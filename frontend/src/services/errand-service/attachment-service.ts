import type { ErrandAttachmentDTO } from '@data-contracts/backend/data-contracts';
import type { ErrandFormAttachment } from '@interfaces/errand-form';
import { apiService } from '@services/api-service';

/** The purpose name is the bilagetyp the citizen picked, so a reopened errand validates as it did. */
const toFormAttachment = ({ purpose, ...attachment }: ErrandAttachmentDTO): ErrandFormAttachment => ({
  ...attachment,
  ...(purpose?.name ? { category: purpose.name } : {}),
});

/** Mirrors the backend's multer limit; checked here so an oversized file never leaves the browser. */
export const MAX_ATTACHMENT_SIZE_MB = 50;

/** Mirrors ALLOWED_MIME_TYPES in the backend; refuses at the picker what the backend would reject. */
export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'application/msword',
  'application/pdf',
  'application/rtf',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/bmp',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'text/plain',
];

export const getErrandAttachments = async (errandId: string): Promise<ErrandFormAttachment[]> =>
  apiService
    .get<ErrandAttachmentDTO[]>(`supportmanagement/errand/${errandId}/attachments`)
    .then((res) => res.data.map(toFormAttachment));

export const updateErrandAttachmentCategory = async (
  errandId: string,
  attachmentId: string,
  category: string
): Promise<void> => {
  await apiService.patch(`supportmanagement/errand/${errandId}/attachments/${attachmentId}`, { category });
};

export const uploadErrandAttachment = async (errandId: string, file: File, category?: string): Promise<void> => {
  const formData = new FormData();
  formData.append('files', file, file.name);
  if (category) formData.append('category', category);

  // Empty headers so axios sets multipart/form-data with its own boundary; the shared default of
  // application/json would make the upload unparsable upstream.
  await apiService.post(`supportmanagement/errand/${errandId}/attachments`, formData, { headers: {} });
};

export const deleteErrandAttachment = async (errandId: string, attachmentId: string): Promise<void> => {
  await apiService.delete(`supportmanagement/errand/${errandId}/attachments/${attachmentId}`);
};

export const downloadErrandAttachment = async (errandId: string, attachmentId: string): Promise<Blob> =>
  apiService
    .get<Blob>(`supportmanagement/errand/${errandId}/attachments/${attachmentId}`, { responseType: 'blob' })
    .then((res) => res.data);

/** What the errand holds after a send, and what is still only in the browser. */
export interface AttachmentSendResult {
  stored: ErrandFormAttachment[];
  pending: ErrandFormAttachment[];
}

/**
 * SupportManagement takes an attachment only for an errand that exists, so files picked during
 * registration wait in form state and are sent once the errand has an id. Uploads run one at a
 * time and stop at the first failure. A refused upload leaves nothing on the errand, so what
 * comes back as pending is exactly what a new attempt has to send.
 */
export async function sendPendingAttachments(
  errandId: string,
  attachments: ErrandFormAttachment[] | undefined
): Promise<AttachmentSendResult> {
  const queue = attachments ?? [];
  const stored: ErrandFormAttachment[] = [];

  for (const [index, attachment] of queue.entries()) {
    if (!attachment.file) {
      stored.push(attachment);
      continue;
    }

    try {
      await uploadErrandAttachment(errandId, attachment.file, attachment.category);
      stored.push(attachment);
    } catch {
      return { stored, pending: queue.slice(index).filter((candidate) => !!candidate.file) };
    }
  }

  return { stored, pending: [] };
}
