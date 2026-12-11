'use client';

import i18nConfig from '@app/i18nConfig';
import {
  errandFormDataContractErrorMessage,
  jsonParametersToErrandFormData,
} from '@components/json/utils/schema-utils';
import { useMyStakeholder } from '@contexts/my-stakeholder-context';
import { ErrandDTO } from '@data-contracts/backend/data-contracts';
import { ErrandFormDTO, ErrandLifecycle } from '@interfaces/errand-form';
import { createErrand, updateErrand } from '@services/errand-service/errand-service';
import { useSnackbar } from '@sk-web-gui/react';
import { SaveIntent, validateErrandForSave } from '@utils/errand-preconditions';
import { prepareErrandForApi } from '@utils/prepare-errand';
import { hasCitizen, withCitizenAsContact } from '@utils/stakeholder';
import { isAxiosError } from 'axios';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errandPath } from 'src/constants/services';
import { useAttachmentUpload } from 'src/hooks/use-attachment-upload';
import { useReportValidationError } from 'src/hooks/use-report-validation-error';
import { useService } from 'src/hooks/use-service';
import { useMetadataStore } from 'src/stores/metadata-store';

/**
 * Saving is the same sequence for the desktop button group and the wizard: check the
 * preconditions, prepare, write the errand as a draft, send the pending bilagor, activate it once
 * they have all arrived, then reset the form to what upstream answered. A registration whose
 * attachments do not all arrive stays a draft, so a handler never meets an errand that is missing the
 * attachments it requires. `saveDraft` validates on its own. Registration is confirmed in a dialog
 * first, so the surface calls `validate('register')` before opening it and `register` only saves.
 *
 * Every errand lists the citizen, as owner or as contact person. A form where they are neither is
 * completed in `validate` after the citizen has seen `citizenPrompt`, which the surface renders.
 *
 * `saving` names the save in flight so the surface can show it and lock its buttons; a save
 * started while another runs is dropped, which stops a double click from creating two errands.
 */
export const useSaveErrand = () => {
  const { t } = useTranslation();
  const service = useService();
  const { t: tForms, i18n } = useTranslation('forms');
  const locale = i18n.resolvedLanguage ?? i18nConfig.defaultLocale;
  const toastMessage = useSnackbar();
  const reportValidationError = useReportValidationError();
  const router = useRouter();
  const { getValues, reset, setValue, watch } = useFormContext<ErrandFormDTO>();
  const self = useMyStakeholder();
  const [citizenPromptResolve, setCitizenPromptResolve] = useState<((proceed: boolean) => void) | null>(null);
  const namespace = useMetadataStore((state) => state.metadata?.namespace);
  const uploadAttachments = useAttachmentUpload();
  const errandId = watch('id');
  const [saving, setSaving] = useState<SaveIntent | null>(null);
  // State lags a render behind, so two clicks in the same tick would both see `saving === null`.
  const savingRef = useRef(false);

  const ensureCitizenIncluded = async (): Promise<boolean> => {
    if (!self || hasCitizen(getValues('stakeholders'), self)) return true;

    const proceed = await new Promise<boolean>((resolve) => {
      setCitizenPromptResolve(() => resolve);
    });
    setCitizenPromptResolve(null);
    if (!proceed) return false;

    setValue('stakeholders', withCitizenAsContact(getValues('stakeholders'), self), { shouldDirty: true });
    return true;
  };

  const validate = async (intent: SaveIntent): Promise<boolean> => {
    const errors = await validateErrandForSave(getValues(), intent, { t, tForms, locale, namespace });
    if (errors.length > 0) {
      reportValidationError(errors[0]);
      return false;
    }

    return ensureCitizenIncluded();
  };

  // The backend answers a refused save with a status but no upstream body, so the status is the
  // only clue the citizen gets about what went wrong; 429 is the one they can act on themselves.
  const saveErrorMessage = (error: unknown): string => {
    const contractMessage = errandFormDataContractErrorMessage(error, tForms);
    if (contractMessage) return contractMessage;
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status === 429) return t('errand-information:save_message.too_many_requests');
    return status === undefined ?
        t('errand-information:save_message.error')
      : t('errand-information:save_message.error_with_status', { status });
  };

  /** Written as a draft whatever the intent: the errand is activated only once every bilaga has arrived. */
  const writeDraft = async (): Promise<ErrandDTO> => {
    const errandData = prepareErrandForApi(getValues(), 'DRAFT', namespace);
    return errandId ? updateErrand(errandId, errandData) : createErrand(errandData);
  };

  /**
   * Files the errand. Sent as the whole errand rather than as a lifecycle on its own, since that
   * is the body a registration has always used and nothing has changed since the draft was
   * written a moment earlier.
   */
  const activate = async (id: string): Promise<ErrandDTO> =>
    updateErrand(id, prepareErrandForApi(getValues(), 'ACTIVE', namespace));

  /** Upstream answers a saved errand with its id; without one there is nothing to attach to or activate. */
  const savedId = (draft: ErrandDTO): string => {
    if (!draft.id) throw new Error('The saved errand came back without an id');
    return draft.id;
  };

  /** Keeps a new attempt from filing a second errand: the draft exists even where the save stopped. */
  const rememberDraft = (id: string) => {
    setValue('id', id);
    setValue('lifecycle', 'DRAFT');
  };

  const uploadErrorMessage = (lifecycle: ErrandLifecycle): string => {
    if (lifecycle === 'ACTIVE') return t('errand-information:attachments.upload_error_register');
    return t('errand-information:attachments.upload_error_draft');
  };

  const save = async (lifecycle: ErrandLifecycle, successMessage: string): Promise<ErrandDTO | undefined> => {
    if (savingRef.current) return undefined;
    savingRef.current = true;
    setSaving(lifecycle === 'DRAFT' ? 'draft' : 'register');
    try {
      const draft = await writeDraft();
      const id = savedId(draft);
      rememberDraft(id);

      const pending = await uploadAttachments(id);
      if (pending.length > 0) {
        toastMessage({ position: 'bottom', status: 'error', message: uploadErrorMessage(lifecycle) });
        return undefined;
      }

      const errand = lifecycle === 'ACTIVE' ? await activate(id) : draft;
      const errandFormData = jsonParametersToErrandFormData(errand.jsonParameters);
      toastMessage({ position: 'bottom', status: 'success', message: successMessage });
      reset({ ...errand, errandFormData });
      return errand;
    } catch (error: unknown) {
      toastMessage({ position: 'bottom', status: 'error', message: saveErrorMessage(error) });
      return undefined;
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  };

  /** `navigate` opens the saved errand; a draft reopened from the list stays where it is. */
  const saveDraft = async ({ navigate }: { navigate: boolean }): Promise<void> => {
    if (!(await validate('draft'))) return;

    const errand = await save('DRAFT', t('errand-information:save_message.draft'));
    if (errand && navigate) router.push(errandPath(service, errand.errandNumber));
  };

  const register = async ({ logout = false }: { logout?: boolean } = {}): Promise<void> => {
    const errand = await save('ACTIVE', t('errand-information:save_message.register'));
    if (errand) router.push(logout ? '/logout' : errandPath(service, errand.errandNumber));
  };

  const citizenPrompt = {
    show: citizenPromptResolve !== null,
    onClose: () => citizenPromptResolve?.(false),
    onConfirm: () => citizenPromptResolve?.(true),
  };

  return { validate, saveDraft, register, citizenPrompt, saving };
};
