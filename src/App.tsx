import React, { useMemo } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { KryonProvider, useKryon } from './context/KryonContext';
import { AppLayout } from './components/AppLayout';
import { KryonLoginTransition, KryonLogoutTransition } from './components/Primitives';
import { getPaperGrainDataUrl } from './utils/format';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { LedgerPage } from './pages/LedgerPage';
import { LogisticsPage } from './pages/LogisticsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { SettingsPage } from './pages/SettingsPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useKryon();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const AppShellRouter: React.FC = () => {
  const {
    loginTransition,
    logoutTransition,
    theme,
    reducedMotion,
    handleTransitionMidpoint,
    handleTransitionComplete,
    handleLogoutMidpoint,
    handleLogoutComplete,
    session,
  } = useKryon();

  const operatorName =
    loginTransition.pendingSession?.operator?.name || session?.operator?.name || 'Operator';

  const grainUrl = useMemo(() => getPaperGrainDataUrl(), []);

  return (
    <>
      <div
        className="kryon-paper-grain"
        style={grainUrl ? { backgroundImage: `url(${grainUrl})` } : undefined}
      />

      <KryonLoginTransition
        active={loginTransition.active}
        reducedMotion={reducedMotion}
        operatorName={operatorName}
        onMidpoint={handleTransitionMidpoint}
        onComplete={handleTransitionComplete}
      />

      <KryonLogoutTransition
        active={logoutTransition.active}
        theme={theme}
        reducedMotion={reducedMotion}
        operatorName={session?.operator?.name}
        onMidpoint={handleLogoutMidpoint}
        onComplete={handleLogoutComplete}
      />

      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={session ? <Navigate to="/dashboard" replace /> : <LoginPage />}
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="ledger" element={<LedgerPage />} />
            <Route path="logistics" element={<LogisticsPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to={session ? '/dashboard' : '/login'} replace />} />
        </Routes>
      </BrowserRouter>
    </>
  );
};

export function App() {
  return (
    <KryonProvider>
      <AppShellRouter />
    </KryonProvider>
  );
}

export default App;
