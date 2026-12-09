import {
  getErrandAttachments,
  sendPendingAttachments,
  updateErrandAttachmentCategory,
} from '@services/errand-service/attachment-service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
}));

vi.mock('@services/api-service', () => ({
  apiService: apiMocks,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('attachment service', () => {
  it('reads the stored purpose back as the bilagetyp', async () => {
    apiMocks.get.mockResolvedValue({
      data: [
        {
          id: 'a-1',
          fileName: 'fullmakt.pdf',
          purpose: { id: 'p-1', name: 'POWER_OF_ATTORNEY', displayName: 'Fullmakt' },
        },
        { id: 'a-2', fileName: 'ovrigt.pdf' },
      ],
    });

    await expect(getErrandAttachments('errand-id')).resolves.toEqual([
      { id: 'a-1', fileName: 'fullmakt.pdf', category: 'POWER_OF_ATTORNEY' },
      { id: 'a-2', fileName: 'ovrigt.pdf' },
    ]);
  });

  it('reads back every file of a bilagetyp', async () => {
    const purpose = { id: 'p-1', name: 'POWER_OF_ATTORNEY', displayName: 'Fullmakt' };
    apiMocks.get.mockResolvedValue({
      data: [
        { id: 'a-1', fileName: 'fullmakt-1.pdf', purpose },
        { id: 'a-2', fileName: 'fullmakt-2.pdf', purpose },
      ],
    });

    await expect(getErrandAttachments('errand-id')).resolves.toEqual([
      { id: 'a-1', fileName: 'fullmakt-1.pdf', category: 'POWER_OF_ATTORNEY' },
      { id: 'a-2', fileName: 'fullmakt-2.pdf', category: 'POWER_OF_ATTORNEY' },
    ]);
  });

  it('retypes a stored attachment through the backend', async () => {
    apiMocks.patch.mockResolvedValue({ data: {} });

    await updateErrandAttachmentCategory('errand-id', 'a-1', 'FLOOR_PLAN');

    expect(apiMocks.patch).toHaveBeenCalledWith('supportmanagement/errand/errand-id/attachments/a-1', {
      category: 'FLOOR_PLAN',
    });
  });
});

// A refused upload leaves nothing on the errand, so what is still pending is what a new attempt
// has to send. These cover that bookkeeping, which is what keeps a retry from filing duplicates.
describe('sending the bilagor that are still only in the browser', () => {
  const picked = (fileName: string) => ({ fileName, file: new File(['x'], fileName, { type: 'application/pdf' }) });

  it('sends a picked file and leaves a stored one alone', async () => {
    apiMocks.post.mockResolvedValue({ data: {} });
    const stored = { id: 'a-1', fileName: 'stored.pdf' };
    const file = picked('ny.pdf');

    const result = await sendPendingAttachments('errand-id', [stored, file]);

    expect(apiMocks.post).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ stored: [stored, file], pending: [] });
  });

  it('stops at the first failure and answers with the files that are left', async () => {
    apiMocks.post.mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('upstream'));
    const first = picked('forst.pdf');
    const second = picked('andra.pdf');
    const third = picked('tredje.pdf');

    const result = await sendPendingAttachments('errand-id', [first, second, third]);

    expect(apiMocks.post).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ stored: [first], pending: [second, third] });
  });

  it('counts a stored file as stored even when an earlier upload failed', async () => {
    apiMocks.post.mockRejectedValue(new Error('upstream'));
    const file = picked('ny.pdf');
    const stored = { id: 'a-1', fileName: 'stored.pdf' };

    const result = await sendPendingAttachments('errand-id', [file, stored]);

    expect(result.pending).toEqual([file]);
  });

  it('takes an errand with no bilagor at all', async () => {
    await expect(sendPendingAttachments('errand-id', undefined)).resolves.toEqual({ stored: [], pending: [] });
    expect(apiMocks.post).not.toHaveBeenCalled();
  });
});
