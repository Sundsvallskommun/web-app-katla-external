import { SaveIntent } from '@utils/errand-preconditions';
import { useTranslation } from 'react-i18next';

/** Announces a save in flight; the region stays mounted so screen readers pick up the change. */
export const SavingStatus: React.FC<{ saving: SaveIntent | null }> = ({ saving }) => {
  const { t } = useTranslation();

  return (
    <span role="status" className="sr-only" data-cy="saving-status">
      {saving === 'draft' && t('errand-information:saving.draft_status')}
      {saving === 'register' && t('errand-information:saving.register_status')}
    </span>
  );
};
