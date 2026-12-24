/**
 * Settings: delete the account, for good. Order matters. Sync is paused first so nothing is sent back, the server
 * copy is erased while the sign-in can still ask for it, then the sign-in itself is removed, and only then is this
 * device cleared. If the sign-in cannot be removed, sync stays paused and the person can finish later.
 */
import { useReverification, useUser } from '@clerk/clerk-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SectionCard from '../../components/SectionCard.jsx';
import { requestRemoval } from '../../core/account/removeDeviceData';
import { Events, track } from '../../core/analytics';
import { uploadOnce } from '../../core/analytics/upload';
import { useAppAuth } from '../../core/context/AuthContext';
import { useTheme } from '../../core/context/ThemeContext';
import { syncEnabled } from '../../core/sync/flag';
import { heldUser, holdSync, releaseSync, useHeldUser } from '../../core/sync/hold';
import { authHeaders } from '../../core/utils/authToken';
import { apiUrl } from '../../core/utils/apiUrl';
import { downloadDataFile } from './download';

/** Time for a save already on its way to arrive before the erase, so it is erased with the rest. */
export const SETTLE_MS = 3_000;
const SUPPORT = 'support@gylio.app';

/** Erases everything the server keeps for the signed-in person. Safe to repeat. */
const eraseServerData = async () => {
  const response = await fetch(apiUrl('/api/me'), { method: 'DELETE', headers: await authHeaders() });
  if (!response.ok) throw new Error(`erase failed: ${response.status}`);
};

type Step = 'idle' | 'confirm' | 'busy' | 'failed' | 'signInLeft' | 'stillUnfinished';

/** The funnel from the question to a finished deletion; nothing about the person or their data. */
const count = (step: string) => track(Events.ACCOUNT_DELETE, { step });

/** Clearing this device also clears the events waiting to be sent, so these get a moment to leave first. */
const SEND_WAIT_MS = 2_000;
const sendCounts = () =>
  Promise.race([
    (async () => {
      while ((await uploadOnce()) > 0);
    })(),
    new Promise((resolve) => window.setTimeout(resolve, SEND_WAIT_MS)),
  ]);

/**
 * Where a failed attempt leaves the person. A hold from an earlier attempt means the server may already be erased, so
 * this attempt failing must not let sync start again and send everything back.
 */
const afterFailure = (erased: boolean, startedBefore: boolean): Step => {
  if (erased) return 'signInLeft';
  if (startedBefore) return 'stillUnfinished';
  releaseSync();
  return 'failed';
};

const useButtonStyle = (danger = false): React.CSSProperties => {
  const { theme } = useTheme();
  const color = danger ? theme.colors.errorStrong : theme.colors.primary;
  return {
    minHeight: 44, padding: `0 ${theme.spacing.md}px`, borderRadius: theme.shape.radiusFull,
    border: `1.5px solid ${color}`, background: 'transparent', color, fontWeight: 600, cursor: 'pointer',
  };
};

type ConfirmProps = { busy: boolean; onDelete: () => void; onCancel: () => void };

/** What goes and what stays, then a tick before the button works: nothing here can be undone. */
function Confirm({ busy, onDelete, onCancel }: ConfirmProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [understood, setUnderstood] = useState(false);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const button = useButtonStyle();
  const danger = useButtonStyle(true);
  useEffect(() => titleRef.current?.focus(), []);

  return (
    <div role="group" aria-labelledby={titleId} style={{ display: 'grid', gap: theme.spacing.sm }}>
      <h3 id={titleId} ref={titleRef} tabIndex={-1} style={{ margin: 0, fontSize: '1rem' }}>{t('account.delete.confirmTitle')}</h3>
      {['server', 'signIn', 'device', 'stays'].map((line) => <p key={line} style={{ margin: 0 }}>{t(`account.delete.${line}`, { email: SUPPORT })}</p>)}
      <p style={{ margin: 0, color: theme.colors.muted }}>{t('account.signOut.downloadHint')}</p>
      <label style={{ display: 'flex', gap: theme.spacing.sm, alignItems: 'center', minHeight: 44 }}>
        <input type="checkbox" checked={understood} disabled={busy} onChange={(event) => setUnderstood(event.target.checked)} />
        {t('account.delete.understand')}
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        <button type="button" style={button} onClick={() => downloadDataFile()}>{t('account.download')}</button>
        <button type="button" style={{ ...danger, opacity: understood ? 1 : 0.5 }} onClick={onDelete} disabled={busy || !understood}>
          {t('account.delete.confirm')}
        </button>
        <button type="button" style={button} onClick={onCancel} disabled={busy}>{t('account.signOut.cancel')}</button>
      </div>
    </div>
  );
}

/** The deletion itself, and where it has got to. */
const useDeletion = (userId: string, deleteSignIn: () => Promise<unknown>) => {
  const [step, setStep] = useState<Step>('idle');

  const run = async () => {
    setStep('busy');
    count('started');
    const startedBefore = heldUser() === userId;
    let erased = false;
    try {
      holdSync(userId);
      await new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
      await eraseServerData();
      erased = true;
      await deleteSignIn();
    } catch (error) {
      console.warn('Account deletion did not finish', error instanceof Error ? error.message : error);
      const next = afterFailure(erased, startedBefore);
      count(next === 'failed' ? 'failed' : 'sign_in_left');
      setStep(next);
      return;
    }
    count('deleted');
    await sendCounts();
    requestRemoval(userId);
    window.location.replace(`${import.meta.env.BASE_URL}sign-in`);
  };

  return { step, setStep, run };
};

type ActionsProps = { step: Step; finishOnly: boolean; onStep: (step: Step) => void; onDelete: () => void };

/** The button that opens the question, or, once something has been erased, the only one left: finish. */
function Actions({ step, finishOnly, onStep, onDelete }: ActionsProps) {
  const { t } = useTranslation();
  const openRef = useRef<HTMLButtonElement>(null);
  const danger = useButtonStyle(true);
  if (finishOnly) {
    return (
      <div>
        <button type="button" style={danger} onClick={onDelete}>{t('account.delete.finish')}</button>
      </div>
    );
  }
  const ask = () => {
    count('asked');
    onStep('confirm');
  };
  const cancel = () => {
    count('cancelled');
    onStep('idle');
    requestAnimationFrame(() => openRef.current?.focus());
  };
  return (
    <>
      <div>
        <button type="button" ref={openRef} style={danger} onClick={ask} disabled={step === 'busy'} aria-expanded={step !== 'idle'}>
          {t('account.delete.open')}
        </button>
      </div>
      {step !== 'idle' && <Confirm busy={step === 'busy'} onDelete={onDelete} onCancel={cancel} />}
    </>
  );
}

/** What the person is told about where the deletion has got to. */
function Progress({ step, unfinished }: { step: Step; unfinished: boolean }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const problem = {
    failed: 'account.delete.failed',
    signInLeft: 'account.delete.signInLeft',
    stillUnfinished: 'account.delete.stillUnfinished',
  }[step as 'failed' | 'signInLeft' | 'stillUnfinished'];
  return (
    <>
      {unfinished && <p role="alert" style={{ margin: 0 }}>{t('account.delete.unfinished')}</p>}
      <p role="status" style={{ margin: 0 }}>{step === 'busy' ? t('account.delete.busy') : ''}</p>
      {problem && <p role="alert" style={{ margin: 0, color: theme.colors.errorStrong }}>{t(problem, { email: SUPPORT })}</p>}
    </>
  );
}

type Person = NonNullable<ReturnType<typeof useUser>['user']>;

function DeleteAccount({ userId, user }: { userId: string; user: Person }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  // Clerk may ask for the password or a code again before it removes a sign-in; this shows that step.
  const deleteSignIn = useReverification(async () => user.delete());
  const { step, setStep, run } = useDeletion(userId, deleteSignIn);
  const unfinished = useHeldUser() === userId && step === 'idle';

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: theme.spacing.md }}>
      <p style={{ margin: 0 }}>{t('account.delete.intro')}</p>
      <Progress step={step} unfinished={unfinished} />
      {/* Once something has been erased there is no going back, only finishing. */}
      <Actions step={step} finishOnly={unfinished || step === 'signInLeft' || step === 'stillUnfinished'} onStep={setStep} onDelete={() => void run()} />
    </div>
  );
}

/** A provider that does not let people remove their own sign-in leaves only email. */
function DeleteAccountBody({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { user } = useUser();
  if (!user) return null;
  if (!user.deleteSelfEnabled) return <p style={{ margin: 0 }}>{t('account.delete.byEmail', { email: SUPPORT })}</p>;
  return <DeleteAccount userId={userId} user={user} />;
}

/** The Settings card, only for someone signed in, in a build that keeps data in an account. */
export default function DeleteAccountCard() {
  const { t } = useTranslation();
  const { userId, clerkEnabled } = useAppAuth();
  if (!syncEnabled() || !clerkEnabled || !userId) return null;
  return (
    <SectionCard title={t('account.delete.heading')}>
      <DeleteAccountBody userId={userId} />
    </SectionCard>
  );
}
