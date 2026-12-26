import { Suspense, lazy, useState } from 'react';
import { ToastProvider } from './contexts/ToastContext';
import { AppProvider, useApp } from './contexts/AppContext';
import { AuthGate } from './components/auth/AuthGate';
import { AppShell } from './components/layout/AppShell';
import { OnboardingTourModal } from './components/layout/OnboardingTourModal';
import { AmbientCommandCanvas } from './components/three/AmbientCommandCanvas';
import { EntryGatePage } from './pages/EntryGatePage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { VaultPage } from './pages/VaultPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplatesHubPage } from './pages/TemplatesHubPage';

const MotivationPage = lazy(() =>
  import('./pages/MotivationPage').then((m) => ({ default: m.MotivationPage }))
);

function ObsidianRouter() {
  const { isLocked, activePage } = useApp();

  // Personal custom welcome screen after sign-in (only shown if user uploaded one)
  if (isLocked) {
    return <EntryGatePage mode="personal" />;
  }

  return (
    <>
      <AppShell>
        {activePage === 'command-center' && <CommandCenterPage />}
        {activePage === 'analytics' && <AnalyticsPage />}
        {activePage === 'vault' && <VaultPage />}
        {activePage === 'templates' && <TemplatesHubPage />}
        {activePage === 'settings' && <SettingsPage />}
        {activePage === 'motivation' && (
          <Suspense
            fallback={
              <div className="obsidian-glass rounded-2xl p-10 text-center text-sm text-slate-400">
                Initializing 3D Motivation Studio...
              </div>
            }
          >
            <MotivationPage />
          </Suspense>
        )}
      </AppShell>
      <OnboardingTourModal />
    </>
  );
}

function RootFlow() {
  // Immutable Default Opening Screen shown every time the website opens
  const [enteredOpeningGate, setEnteredOpeningGate] = useState(false);

  if (!enteredOpeningGate) {
    return (
      <EntryGatePage
        mode="default"
        onUnlockOverride={() => setEnteredOpeningGate(true)}
      />
    );
  }

  return (
    <AuthGate>
      <ObsidianRouter />
    </AuthGate>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <AmbientCommandCanvas />
        <RootFlow />
      </AppProvider>
    </ToastProvider>
  );
}
