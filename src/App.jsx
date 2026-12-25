import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { followHashLinks, hashRoute, isArtifactTarget } from './core/utils/runtimeTarget';
import {
  Navigate,
  Outlet,
  RouterProvider,
  createBrowserRouter,
  createMemoryRouter,
  useLocation,
  useMatches,
  useNavigate
} from 'react-router-dom';
import { useFocusRescue } from './core/hooks/useFocusRescue';
import { useTranslation } from 'react-i18next';
import { useAuth, UserButton } from '@clerk/clerk-react';
import NavBar from './components/NavBar.jsx';
import TaskList from './features/tasks/components/TaskList';
import OnboardingFlow from './onboarding/OnboardingFlow.jsx';
import useOnboardingFlow from './hooks/useOnboardingFlow.jsx';
import LanguageToggle from './components/atoms/LanguageToggle.tsx';
import DateTimeWidget from './components/atoms/DateTimeWidget.tsx';
import { useTheme } from './core/context/ThemeContext';
import TintLayer from './components/TintLayer.jsx';
import useDB from './core/hooks/useDB';
import { useMediaQuery } from './core/hooks/useMediaQuery';
import { getLocalDateKey } from './core/hooks/useClock';
import useBackgroundSync from './core/hooks/useBackgroundSync';
import { SyncRoot } from './core/sync/SyncRoot';
import { WholeDeviceSaving } from './core/sync/WholeDeviceSaving';
import { AccountDataGate } from './core/account/AccountDataGate';
import { SignInWaitNotice, useSignInWait } from './core/account/SignInWait';
import { SyncStatusChip } from './components/SyncStatus';
import SignInPage from './features/auth/SignInPage';
import SignUpPage from './features/auth/SignUpPage';
import { AuthProvider } from './core/context/AuthContext';
import { useSubscription } from './features/subscription/useSubscription';
import UpgradePrompt from './features/subscription/UpgradePrompt';
import { useAppAuth } from './core/context/AuthContext';
import WelcomeBackBanner from './components/WelcomeBackBanner';
import { track, Events } from './core/analytics';
import GuidedTourOverlay from './components/GuidedTourOverlay';
import TourFlowSelector from './components/TourFlowSelector';
import { useGuidedTour } from './core/context/GuidedTourContext';
import { useDailyMode } from './features/dashboard/useDailyMode';
import { usePageTitle } from './core/hooks/usePageTitle';
import DailyCommandCenter from './features/dashboard/DailyCommandCenter';
import { EntitlementProvider } from './features/billing/EntitlementContext';
import TrialBanner from './features/billing/TrialBanner';
import StorageFullNotice from './components/StorageFullNotice';
import FeedbackButton from './features/feedback/FeedbackButton';
import { reportsEnabled, serverFeaturesEnabled } from './core/utils/serverFeatures';
import { installErrorCapture } from './features/feedback/diagnostics';
import { analyticsUploadEnabled, startAnalyticsUpload } from './core/analytics/upload';
import { startHealthTelemetry } from './core/analytics/health';
import { AccountSyncProvider } from './features/account/AccountSyncContext';
import SyncConflictBanner from './features/account/SyncConflictBanner';
import { NotFoundPage, RouteErrorPage } from './features/routeProblem/RouteProblem';
import ReminderWatcher from './features/reminders/ReminderWatcher';
import TimerAnnouncer from './features/reminders/TimerAnnouncer';

// Phones reach feedback from Settings → Report a bug or idea, so the header stays one line. A build with nowhere to
// send a report (reportsEnabled in serverFeatures.ts: GitHub Pages) shows no button that cannot send.
function HeaderFeedback({ isOnboarding, isMobile }) {
  return isOnboarding || isMobile || !reportsEnabled() ? null : <FeedbackButton />;
}

// Pages most visits never open (the legal texts alone are 90 kB) are downloaded when first opened.
// The service worker caches them at install, so they open offline too; one whose file is gone after
// a deploy shows the "update available" page (RouteProblem).
const LegalPage = lazy(() => import('./features/legal/LegalPage'));
const PricingPage = lazy(() => import('./features/subscription/PricingPage'));
const QaPage = lazy(() => import('./features/feedback/QaPage'));
const AdminPage = lazy(() => import('./features/admin/AdminPage'));
// Tabs other than the first screen download when opened (and in the background once the first screen is up), so the first paint waits for less script.
const loadCalendarView = () => import('./components/CalendarView.jsx');
const CalendarView = lazy(loadCalendarView);
const loadBudgetView = () => import('./components/BudgetView.jsx');
const BudgetView = lazy(loadBudgetView);
const loadRewardsView = () => import('./components/RewardsView.jsx');
const RewardsView = lazy(loadRewardsView);
const loadSettingsView = () => import('./components/SettingsView.jsx');
const SettingsView = lazy(loadSettingsView);
const loadSocialPlansView = () => import('./features/social/components/SocialPlansView');
const SocialPlansView = lazy(loadSocialPlansView);
const loadConnectionLabView = () => import('./features/connectionLab/components/ConnectionLabView');
const ConnectionLabView = lazy(loadConnectionLabView);
const loadRoutinesView = () => import('./features/routines/components/RoutinesView');
const RoutinesView = lazy(loadRoutinesView);

/**
 * Starts downloading the other tabs once the browser is idle after the first screen, so opening one rarely waits.
 * A failed download is ignored here: opening the tab asks again and shows its own message.
 */
function preloadTabs() {
  const start = () => [loadCalendarView, loadBudgetView, loadRoutinesView, loadSettingsView, loadSocialPlansView, loadRewardsView, loadConnectionLabView].forEach((load) => load().catch(() => undefined));
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(start, { timeout: 4000 });
  else setTimeout(start, 2000);
}

/** Holds the place of a page that is still downloading. */
function OnDemand({ children }) {
  const { t } = useTranslation();
  return <Suspense fallback={<p role="status" style={{ padding: 16 }}>{t('loading')}</p>}>{children}</Suspense>;
}

// A page that opens with its own title. There the app name in the header is a label, not a second page title,
// so a screen reader's list of headings starts with the page the person is on.
const OWN_TITLE = { handle: { ownTitle: true } };

// The report page and the admin console need a server that takes reports; without one, an old link opens Tasks.
export function reportRoutes() {
  const pages = { qa: <OnDemand><QaPage /></OnDemand>, admin: <OnDemand><AdminPage /></OnDemand> };
  return Object.entries(pages).map(([path, page]) => ({ path, ...OWN_TITLE, element: reportsEnabled() ? page : <Navigate to="/tasks" replace /> }));
}

/** The app name: the page's title on screens that have no title of their own, plain text on those that do. */
function AppName() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const Tag = useMatches().some((match) => match.handle?.ownTitle) ? 'p' : 'h1';
  return (
    <Tag
      style={{
        margin: 0,
        color: theme.colors.text,
        fontFamily: theme.typography.heading.family,
        fontWeight: theme.typography.heading.weight,
        fontSize: '1.125rem',
        letterSpacing: '-0.02em',
      }}
    >
      {t('appName')}
    </Tag>
  );
}

function AppHeader({ clerkEnabled }) {
  const { t } = useTranslation();
  const { selections, updateSelections } = useOnboardingFlow();
  const { theme } = useTheme();
  const location = useLocation();
  const { tourState, openSelector } = useGuidedTour();
  const isOnboarding = location.pathname === '/onboarding';
  // The same width at which index.html hides the clock and the read-aloud button.
  const isMobile = useMediaQuery('(max-width: 520px)');

  const ttsEnabled = selections?.accessibility?.tts ?? false;
  const toggleTts = () => updateSelections('accessibility', { tts: !ttsEnabled });

  return (
    <header
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: theme.spacing.md,
        flexWrap: 'wrap',
        paddingBottom: theme.spacing.lg,
        borderBottom: `1px solid ${theme.colors.border}`,
        marginBottom: theme.spacing.lg,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: theme.spacing.sm }}>
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: theme.shape.radiusMd,
            background: `linear-gradient(135deg, ${theme.colors.primary} 0%, ${theme.colors.secondary} 100%)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: theme.colors.primaryForeground,
            fontWeight: 700,
            fontSize: '0.875rem',
            boxShadow: theme.shadow.sm,
            flexShrink: 0,
          }}
        >
          G
        </div>
        <AppName />
      </div>

      <div style={{ display: 'flex', gap: theme.spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        {/* Hidden on mobile — system status bar shows time */}
        {!isOnboarding && <span className="header-dt"><DateTimeWidget /></span>}
        {!isOnboarding && (
          <button
            type="button"
            onClick={openSelector}
            aria-label={tourState.active ? t('tour.activeAria', 'Tour active') : tourState.completed ? t('tour.restartAria', 'Restart guide') : t('tour.startAria', 'Start interactive guide')}
            title={tourState.completed ? t('tour.restartButton', 'Restart guide') : t('tour.startButton', 'Start guide')}
            style={{
              padding: `${theme.spacing.xs}px ${theme.spacing.sm}px`,
              minHeight: '44px',
              border: `1px solid ${tourState.active ? theme.colors.primary : theme.colors.border}`,
              borderRadius: theme.shape.radiusFull,
              cursor: 'pointer',
              background: tourState.active ? theme.colors.overlay : 'transparent',
              color: tourState.active ? theme.colors.primary : theme.colors.muted,
              fontFamily: theme.typography.body.family,
              fontSize: '0.8125rem',
              fontWeight: tourState.active ? 600 : 400,
              transition: 'all 150ms',
            }}
          >
            ? {tourState.active ? t('tour.activeLabel', 'Guide on') : t('tour.startButton', 'Guide')}
          </button>
        )}
        <LanguageToggle placement="header" />
        {/* Phones reach feedback from Settings → Report a bug or idea; the header stays one line. */}
        <HeaderFeedback isOnboarding={isOnboarding} isMobile={isMobile} />
        {/* Hidden on mobile — accessible from Settings */}
        {!isOnboarding && (
          <button
            type="button"
            onClick={toggleTts}
            aria-pressed={ttsEnabled}
            className="header-tts"
            style={{
              padding: `${theme.spacing.xs}px ${theme.spacing.sm}px`,
              minHeight: '36px',
              border: `1px solid ${theme.colors.border}`,
              borderRadius: theme.shape.radiusFull,
              cursor: 'pointer',
              background: ttsEnabled ? theme.colors.overlay : 'transparent',
              color: ttsEnabled ? theme.colors.primary : theme.colors.muted,
              fontFamily: theme.typography.body.family,
              fontSize: '0.8125rem',
              fontWeight: ttsEnabled ? 600 : 400,
            }}
          >
            <span aria-hidden="true">{ttsEnabled ? '🔊' : '🔇'}</span> {t('onboarding.accessibility.tts')}
          </button>
        )}
        {clerkEnabled && !isOnboarding && (
          <>
            {!isMobile && <SubscriptionBadge />}
            <div style={{ minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <UserButton afterSignOutUrl={`${import.meta.env.BASE_URL}sign-in`}>
                {/* Next to Clerk's own "Sign out", which keeps the data here: the way out for a shared device. */}
                <UserButton.MenuItems>
                  <UserButton.Action label="signOut" />
                  <UserButton.Link
                    label={t('account.signOut.menu')}
                    labelIcon={<span aria-hidden="true">⌫</span>}
                    href={`${import.meta.env.BASE_URL}settings#sign-out`}
                  />
                </UserButton.MenuItems>
              </UserButton>
            </div>
          </>
        )}
      </div>
    </header>
  );
}

function SubscriptionBadge() {
  const { theme } = useTheme();
  const { isFree } = useSubscription();
  const { userId } = useAppAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  if (!userId) return null;

  if (!isFree) {
    return (
      <span
        style={{
          fontSize: '0.75rem',
          padding: `${theme.spacing.xs - 2}px ${theme.spacing.sm}px`,
          borderRadius: theme.shape.radiusFull,
          background: `linear-gradient(135deg, ${theme.colors.primary}, ${theme.colors.secondary})`,
          color: theme.colors.primaryForeground,
          fontWeight: 700,
          letterSpacing: '0.02em',
        }}
      >
        {t('upgrade.premiumBadge', '✦ Pro')}
      </span>
    );
  }

  // Nothing to sell while Pro can't be bought (serverFeatures.ts): no Upgrade button.
  if (!serverFeaturesEnabled()) return null;

  return (
    <button
      type="button"
      onClick={() => navigate('/pricing')}
      style={{
        fontSize: '0.75rem',
        padding: `${theme.spacing.xs - 2}px ${theme.spacing.sm}px`,
        borderRadius: theme.shape.radiusFull,
        background: theme.colors.overlay,
        color: theme.colors.primary,
        fontWeight: 600,
        border: `1px solid ${theme.colors.primary}`,
        cursor: 'pointer',
        letterSpacing: '0.01em',
      }}
    >
      {t('upgrade.upgradeCta', '✦ Upgrade')}
    </button>
  );
}

function AppLayout({ clerkEnabled }) {
  const { theme } = useTheme();
  const focusRoot = useFocusRescue();

  return (
    <div style={{
      position: 'relative',
      minHeight: '100dvh',
      backgroundColor: theme.colors.background,
      // Safe area: push content away from notch (top) and home indicator (bottom)
      paddingTop: 'env(safe-area-inset-top, 0px)',
      paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      paddingLeft: 'env(safe-area-inset-left, 0px)',
      paddingRight: 'env(safe-area-inset-right, 0px)',
    }}>
      <TintLayer />
      <div
        ref={focusRoot}
        className="app-container"
        style={{
          position: 'relative',
          zIndex: 2,
          fontFamily: theme.typography.body.family,
          padding: `${theme.spacing.lg}px ${theme.spacing.xl}px`,
          maxWidth: '1100px',
          margin: '0 auto',
          color: theme.colors.text,
        }}
      >
        <AppHeader clerkEnabled={clerkEnabled} />
        <SyncStatusChip />
        {/* On every screen, onboarding included: a new device must see the choice before redoing setup. */}
        <SyncConflictBanner />
        <Outlet />
      </div>
      <GuidedTourOverlay />
      <TourFlowSelector />
    </div>
  );
}

function RootRedirectAuthed() {
  const { isOnboardingComplete } = useOnboardingFlow();
  const { isLoaded, isSignedIn } = useAuth();
  const wait = useSignInWait(isLoaded);
  const home = <Navigate to={isOnboardingComplete ? '/tasks' : '/onboarding'} replace />;
  if (!isLoaded) return wait === 'local' ? home : <SignInWaitNotice wait={wait} />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  return home;
}

function RootRedirectNoAuth() {
  const { isOnboardingComplete } = useOnboardingFlow();
  return <Navigate to={isOnboardingComplete ? '/tasks' : '/onboarding'} replace />;
}

/** While sign-in is checked, the person whose data this is gets it offline or on a slow line (see SignInWait.tsx). */
function ProtectedLayoutAuthed() {
  const { isLoaded, isSignedIn } = useAuth();
  const wait = useSignInWait(isLoaded);
  if (!isLoaded) return wait === 'local' ? <Outlet /> : <SignInWaitNotice wait={wait} />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  return <Outlet />;
}

function ProtectedLayoutNoAuth() {
  return <Outlet />;
}

function OnboardingRoute() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isOnboardingComplete } = useOnboardingFlow();
  const { theme } = useTheme();
  const { ready, getTasks, insertTask } = useDB();
  const [pendingSeed, setPendingSeed] = useState(null);
  const [isSeeding, setIsSeeding] = useState(false);

  const seedStarterData = useCallback(
    async (flowSelections) => {
      const starterGoal = flowSelections?.quickSetup?.starterGoal?.trim() ?? '';
      if (!starterGoal) return;

      const existingTasks = await getTasks();
      const normalizedGoal = starterGoal.toLowerCase();
      const hasGoalTask = existingTasks.some(
        (task) => task.title.trim().toLowerCase() === normalizedGoal
      );

      if (!hasGoalTask) {
        // The destination opens on Today. Scheduling the optional starter task
        // for the user's local day keeps the onboarding promise that it will be
        // immediately visible and actionable when setup finishes.
        await insertTask(starterGoal, 'pending', [], getLocalDateKey(), null, null);
      }
    },
    [getTasks, insertTask]
  );

  const handleOnboardingComplete = useCallback((selections) => {
    setPendingSeed(selections);
  }, []);

  useEffect(() => {
    if (!pendingSeed || !ready || isSeeding) return;
    setIsSeeding(true);
    seedStarterData(pendingSeed)
      .catch((error) => {
        console.error('Failed to seed onboarding data', error);
      })
      .finally(() => {
        setIsSeeding(false);
        setPendingSeed(null);
        navigate('/tasks', { replace: true });
      });
  }, [isSeeding, navigate, pendingSeed, ready, seedStarterData]);

  if (isOnboardingComplete && !pendingSeed && !isSeeding) {
    return <Navigate to="/tasks" replace />;
  }

  return (
    <main style={{ marginTop: theme.spacing.lg }}>
      <p style={{ color: theme.colors.muted }}>{t('onboarding.intro')}</p>
      <OnboardingFlow onComplete={handleOnboardingComplete} />
    </main>
  );
}

function TabsLayout() {
  const { t } = useTranslation();
  useEffect(() => preloadTabs(), []);
  const { isOnboardingComplete } = useOnboardingFlow();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();
  const { hasFeature } = useSubscription();

  const navItems = useMemo(
    () => [
      { key: 'tasks', label: t('tasks.title'), locked: false },
      { key: 'calendar', label: t('calendar'), locked: false },
      { key: 'budget', label: t('budget.title'), locked: false },
      { key: 'social', label: t('social.title'), locked: !hasFeature('social') },
      { key: 'connection-lab', label: t('connectionLab.title'), locked: false },
      { key: 'routines', label: t('routines.title'), locked: false },
      { key: 'rewards', label: t('rewards.title'), locked: !hasFeature('rewards') },
      { key: 'settings', label: t('settings'), locked: false },
    ],
    [t, hasFeature]
  );
  const activeKey = location.pathname.replace('/', '') || 'tasks';
  usePageTitle(navItems.find((item) => item.key === activeKey)?.label);

  if (!isOnboardingComplete) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <div style={{ marginTop: theme.spacing.sm }}>
      <NavBar
        items={navItems}
        activeKey={activeKey}
        onNavigate={(key) => navigate(`/${key}`)}
      />
      <ReminderWatcher />
      <TimerAnnouncer />
      <main>
        <StorageFullNotice />
        <WelcomeBackBanner />
        <TrialBanner />
        <Outlet />
      </main>
    </div>
  );
}


// --- Premium gate ---

const PREMIUM_GATE_CONFIG = {
  social: (t) => ({
    featureName: t('social.title'),
    outcomes: [
      t('upgrade.social.outcome1', 'Plan time with people, with an energy level and small steps'),
      t('upgrade.social.outcome2', 'Get a gentle reminder before each plan'),
    ],
    freeAlternative: t('upgrade.social.freeAlt', 'add time with people as a task or a calendar event'),
  }),
  rewards: (t) => ({
    featureName: t('rewards.title'),
    outcomes: [
      t('upgrade.rewards.outcome1', 'Create your own custom rewards and milestones'),
      t('upgrade.rewards.outcome2', 'Unlock animated celebrations for big achievements'),
    ],
    freeAlternative: t('upgrade.rewards.freeAlt', 'earn the three built-in milestone badges'),
  }),
};

function PremiumGate({ feature }) {
  const { hasFeature } = useSubscription();
  const { t } = useTranslation();
  if (!hasFeature(feature)) {
    const config = PREMIUM_GATE_CONFIG[feature]?.(t) ?? { featureName: feature };
    return <UpgradePrompt {...config} />;
  }
  return <Outlet />;
}

// --- Daily Mode task route ---

function TasksRoute() {
  const { dailyMode, setDailyMode } = useDailyMode();
  if (dailyMode) {
    return <DailyCommandCenter onExitSimplified={() => setDailyMode(false)} />;
  }
  return <TaskList />;
}

// --- Router builders ---

/** Router options: a base path on the site; in an artifact, a start at the #/route the file was opened with, if any. */
const routerLocation = () =>
  isArtifactTarget() ? { initialEntries: [hashRoute(typeof window === 'undefined' ? '' : window.location.hash)] } : { basename: import.meta.env.BASE_URL };

function buildAuthRouter(clerkEnabled) {
  const premiumRoutes = [
    {
      path: 'social',
      element: <PremiumGate feature="social" />,
      children: [{ index: true, element: <OnDemand><SocialPlansView /></OnDemand> }],
    },
    // Free up to a limit, unlimited with Pro: the limit lives in the screen itself (useRoutineAllowance).
    { path: 'routines', element: <OnDemand><RoutinesView /></OnDemand> },
    {
      path: 'rewards',
      element: <PremiumGate feature="rewards" />,
      children: [{ index: true, element: <OnDemand><RewardsView /></OnDemand> }],
    },
  ];

  // A tab that fails shows its message in place, so the header and the other tabs stay in reach.
  const tabRoutes = [
    { path: 'tasks', element: <TasksRoute /> },
    { path: 'calendar', element: <OnDemand><CalendarView /></OnDemand> },
    { path: 'budget', element: <OnDemand><BudgetView /></OnDemand> },
    ...premiumRoutes,
    { path: 'connection-lab', element: <OnDemand><ConnectionLabView /></OnDemand> },
    { path: 'settings', element: <OnDemand><SettingsView /></OnDemand> },
  ].map((route) => ({ ...route, errorElement: <RouteErrorPage /> }));

  // Inside an artifact the page is a sandboxed frame (about:srcdoc) with no address: both the path router and the
  // hash router build URLs from it and throw "Invalid URL". The in-memory router needs none; #/route links are
  // followed by followHashLinks (core/utils/runtimeTarget.ts).
  const createRouter = isArtifactTarget() ? createMemoryRouter : createBrowserRouter;
  return createRouter(
    [
      {
        path: '/',
        element: <AppLayout clerkEnabled={clerkEnabled} />,
        // Anything the routes below do not catch themselves: without this the router shows its developer error page.
        errorElement: <div style={{ padding: 16 }}><RouteErrorPage landmark /></div>,
        children: [
          { index: true, element: clerkEnabled ? <RootRedirectAuthed /> : <RootRedirectNoAuth /> },
          { path: 'sign-in/*', ...OWN_TITLE, element: <SignInPage /> },
          { path: 'sign-up/*', ...OWN_TITLE, element: <SignUpPage /> },
          { path: 'pricing', ...OWN_TITLE, element: <OnDemand><PricingPage /></OnDemand> },
          { path: 'privacy', ...OWN_TITLE, element: <OnDemand><LegalPage doc="privacy" /></OnDemand> },
          { path: 'terms', ...OWN_TITLE, element: <OnDemand><LegalPage doc="terms" /></OnDemand> },
          {
            element: clerkEnabled ? <ProtectedLayoutAuthed /> : <ProtectedLayoutNoAuth />,
            children: [
              { path: 'onboarding', element: <OnboardingRoute /> },
              ...reportRoutes(),
              { element: <TabsLayout />, children: tabRoutes },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
    routerLocation()
  );
}

function AppRouterAuthed() {
  const { hydrated } = useOnboardingFlow();
  const router = useMemo(() => followHashLinks(buildAuthRouter(true)), []);
  if (!hydrated) return null;
  return (
    <AuthProvider clerkEnabled={true}>
      {/* Outside everything that reads or sends data, so a different account never sees the previous one's. */}
      <AccountDataGate>
        <EntitlementProvider>
          <WholeDeviceSaving>
            <SyncRoot>
              <RouterProvider router={router} />
            </SyncRoot>
          </WholeDeviceSaving>
        </EntitlementProvider>
      </AccountDataGate>
    </AuthProvider>
  );
}

function AppRouterNoAuth() {
  const { hydrated } = useOnboardingFlow();
  const router = useMemo(() => followHashLinks(buildAuthRouter(false)), []);
  if (!hydrated) return null;
  return (
    <AuthProvider clerkEnabled={false}>
      <EntitlementProvider>
        <AccountSyncProvider>
          <RouterProvider router={router} />
        </AccountSyncProvider>
      </EntitlementProvider>
    </AuthProvider>
  );
}

let appOpenTracked = false;

export default function App({ clerkEnabled = false }) {
  useBackgroundSync();

  React.useEffect(() => {
    installErrorCapture();
    // Once per page load. StrictMode runs effects twice in development, which
    // double-counted app_open on the analytics dashboard.
    if (!appOpenTracked) {
      appOpenTracked = true;
      track(Events.APP_OPEN, { clerkEnabled });
    }
    const stopUpload = startAnalyticsUpload();
    // Only where events have somewhere to go; a static preview would just fill its local queue.
    const stopHealth = analyticsUploadEnabled() ? startHealthTelemetry(track) : () => undefined;
    return () => {
      stopUpload?.();
      stopHealth();
    };
  }, [clerkEnabled]);

  return clerkEnabled ? <AppRouterAuthed /> : <AppRouterNoAuth />;
}
