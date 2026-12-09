import { FormValidationProvider } from '@contexts/form-validation-provider';
import { MyStakeholderContext } from '@contexts/my-stakeholder-context';
import type { StakeholderDTO } from '@data-contracts/backend/data-contracts';
import { mockOrganization } from '@e2e/fixtures/getMyOrganizations';
import { ownerStakeholderFor } from '@e2e/fixtures/getOwnerStakeholder';
import type { ErrandFormDTO } from '@interfaces/errand-form';
import { ErrandButtonGroup } from '@layouts/errand-button-group.component';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createErrandMock, routerPushMock, snackbarMock, updateErrandMock } = vi.hoisted(() => ({
  createErrandMock: vi.fn(),
  routerPushMock: vi.fn(),
  snackbarMock: vi.fn(),
  updateErrandMock: vi.fn(),
}));

vi.mock('@components/cancel-errand-dialog.component', () => ({
  CancelErrandDialog: () => null,
}));

vi.mock('@services/errand-service/errand-service', () => ({
  createErrand: createErrandMock,
  updateErrand: updateErrandMock,
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ service: 'alkoholtillstand' }),
  useRouter: () => ({ push: routerPushMock }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'sv' } }),
}));

vi.mock('src/config/appconfig', () => ({
  appConfig: { features: { draftEnabled: true } },
}));

vi.mock('@sk-web-gui/react', () => {
  // Mirrors the real Button: `loading` swaps in the loading text and disables the button.
  const Button = ({
    children,
    onClick,
    disabled,
    loading,
    loadingText,
    'data-cy': dataCy,
  }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; loadingText?: string; 'data-cy'?: string }) => (
    <button type="button" onClick={onClick} disabled={(disabled ?? false) || (loading ?? false)} data-cy={dataCy}>
      {loading ? loadingText : children}
    </button>
  );
  const Dialog = ({ children, show }: { children?: ReactNode; show?: boolean }) =>
    show ? <div>{children}</div> : null;
  function DialogContent({ children }: { children?: ReactNode }) {
    return <div>{children}</div>;
  }
  function DialogButtons({ children }: { children?: ReactNode }) {
    return <div>{children}</div>;
  }
  Dialog.Content = DialogContent;
  Dialog.Buttons = DialogButtons;

  return { Button, Dialog, useSnackbar: () => snackbarMock };
});

const SELF: StakeholderDTO = { externalId: 'f1e2d3c4-0000-4000-8000-000000000009', firstName: 'Anna' };
const STAKEHOLDERS: ErrandFormDTO['stakeholders'] = [
  ownerStakeholderFor(mockOrganization),
  { ...SELF, role: 'CONTACT', externalIdType: 'PRIVATE' },
];
const SAVED = { id: 'id-1', errandNumber: 'AOT-1', jsonParameters: [] };

const renderButtons = () => {
  const TestForm: React.FC = () => {
    const methods = useForm<ErrandFormDTO>({ defaultValues: { stakeholders: STAKEHOLDERS } });

    return (
      <FormProvider {...methods}>
        <MyStakeholderContext.Provider value={SELF}>
          <FormValidationProvider>
            <ErrandButtonGroup isNewErrand />
          </FormValidationProvider>
        </MyStakeholderContext.Provider>
      </FormProvider>
    );
  };

  return render(<TestForm />);
};

/** A create that stays pending until the test lets it answer. */
const pendingCreate = () => {
  let answer: (value: typeof SAVED) => void = () => undefined;
  createErrandMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      })
  );
  return () => {
    answer(SAVED);
  };
};

const draftButton = () => screen.getByRole('button', { name: /errand-information:(save_draft|saving\.draft)/ });
const registerButton = () => screen.getByRole('button', { name: 'errand-information:register' });
const cancelButton = () => screen.getByRole('button', { name: 'errand-information:cancel' });

describe('While an errand is being saved', () => {
  beforeEach(() => {
    createErrandMock.mockReset();
    routerPushMock.mockReset();
    snackbarMock.mockReset();
    updateErrandMock.mockReset();
  });

  it('shows the save in progress and locks every button', async () => {
    pendingCreate();
    renderButtons();

    fireEvent.click(draftButton());

    await waitFor(() => {
      expect(draftButton()).toHaveTextContent('errand-information:saving.draft');
    });
    expect(draftButton()).toBeDisabled();
    expect(registerButton()).toBeDisabled();
    expect(cancelButton()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('errand-information:saving.draft_status');
  });

  it('creates one errand when the citizen clicks twice', async () => {
    const answer = pendingCreate();
    renderButtons();

    fireEvent.click(draftButton());
    fireEvent.click(draftButton());

    await waitFor(() => {
      expect(createErrandMock).toHaveBeenCalledTimes(1);
    });
    answer();
    await waitFor(() => {
      expect(snackbarMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });
    expect(createErrandMock).toHaveBeenCalledTimes(1);
  });

  it('releases the buttons once the save has answered', async () => {
    const answer = pendingCreate();
    renderButtons();

    fireEvent.click(draftButton());
    await waitFor(() => {
      expect(draftButton()).toBeDisabled();
    });
    answer();

    await waitFor(() => {
      expect(draftButton()).toBeEnabled();
    });
    expect(draftButton()).toHaveTextContent('errand-information:save_draft');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('releases the buttons when the save fails', async () => {
    createErrandMock.mockRejectedValue({ isAxiosError: true, response: { status: 502 } });
    renderButtons();

    fireEvent.click(draftButton());

    await waitFor(() => {
      expect(snackbarMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'error' }));
    });
    expect(draftButton()).toBeEnabled();
    expect(registerButton()).toBeEnabled();
  });
});
