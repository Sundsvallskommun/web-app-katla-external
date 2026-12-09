import type { ErrandFormAttachment, ErrandFormDTO } from '@interfaces/errand-form';
import { getErrandAttachments, sendPendingAttachments } from '@services/errand-service/attachment-service';
import { useFormContext } from 'react-hook-form';

/**
 * What the errand holds once a send has stopped halfway. Read back from upstream so a file that
 * arrived carries its own id and can be opened, retyped or removed; the list it was sent from
 * holds none. With that read refused too, the files are kept without their blob, which at least
 * keeps a new attempt from sending them a second time.
 */
const storedAfterSend = async (errandId: string, stored: ErrandFormAttachment[]): Promise<ErrandFormAttachment[]> =>
  getErrandAttachments(errandId).catch(() => stored.map((attachment) => ({ ...attachment, file: undefined })));

/**
 * Sends the bilagor still only in the browser and keeps the form in step: a file that arrived
 * leaves the pending list, a file that did not stays in it. Answers with the ones still only in
 * the browser, so the caller can hold the registration back rather than file an errand whose
 * bilagor never arrived.
 */
export const useAttachmentUpload = (): ((errandId: string) => Promise<ErrandFormAttachment[]>) => {
  const { getValues, setValue } = useFormContext<ErrandFormDTO>();

  return async (errandId) => {
    const { stored, pending } = await sendPendingAttachments(errandId, getValues('attachments'));
    if (pending.length === 0) return pending;

    setValue('attachments', [...(await storedAfterSend(errandId, stored)), ...pending]);
    return pending;
  };
};
