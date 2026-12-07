import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { useTheme } from './hooks/useTheme';
import { LoginForm } from './components/Auth/LoginForm';
import { SignupForm } from './components/Auth/SignupForm';
import { ForgotPasswordForm } from './components/Auth/ForgotPasswordForm';
import { ResetPasswordForm } from './components/Auth/ResetPasswordForm';
import { SubscriptionGate } from './components/Auth/SubscriptionGate';
import { AppShell } from './components/Layout/AppShell';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { CGV } from './components/Landing';
import { MentionsLegales } from './components/Landing/MentionsLegales';
import { MarketCollector } from './components/MarketSearch/MarketCollector';
import { PublicMarketPage } from './components/PublicMarket/PublicMarketPage';
import { ReunionMarketsDirectory } from './components/PublicMarket/ReunionMarketsDirectory';
import { SubscriptionSelection } from './components/Subscription/SubscriptionSelection';
import { SubscriptionOnboarding } from './components/Subscription/SubscriptionOnboarding';

type AuthMode = 'login' | 'signup';

function AppContent() {
  const { user, loading } = useAuth();
  const { isDark } = useTheme();
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const location = useLocation();

  const publicRoutes = ['/', '/cgv', '/mentions-legales', '/collecte', '/subscription', '/subscription-onboarding', '/login', '/signup', '/forgot-password', '/reset-password'];
  const isPublicRoute = publicRoutes.includes(location.pathname) || location.pathname.startsWith('/marchepublics/974');

  if (loading && !isPublicRoute) {
    return (
      <div className={`min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-100'} flex items-center justify-center transition-colors duration-200`}>
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-orange-200 border-t-orange-600"></div>
          <div className="flex items-center gap-2">
            <img src={`${import.meta.env.BASE_URL}logo1.png`} alt="Le Marché Public.fr" className="h-12 w-auto" />
            <span className={`font-bold text-lg ${isDark ? 'text-white' : 'text-gray-900'}`}>Le Marché Public.fr</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/cgv" element={<CGV />} />
      <Route path="/mentions-legales" element={<MentionsLegales />} />
      <Route path="/collecte" element={<MarketCollector />} />
      <Route path="/subscription" element={<SubscriptionSelection />} />
      <Route path="/subscription-onboarding" element={<SubscriptionOnboarding />} />
      <Route path="/forgot-password" element={
        <div className={`min-h-screen ${isDark ? 'bg-gradient-to-br from-gray-900 via-gray-800 to-orange-900/20' : 'bg-gradient-to-br from-orange-50 via-orange-100 to-orange-200'} flex items-center justify-center p-4 transition-colors duration-200`}>
          <ForgotPasswordForm />
        </div>
      } />
      <Route path="/reset-password" element={
        <div className={`min-h-screen ${isDark ? 'bg-gradient-to-br from-gray-900 via-gray-800 to-orange-900/20' : 'bg-gradient-to-br from-orange-50 via-orange-100 to-orange-200'} flex items-center justify-center p-4 transition-colors duration-200`}>
          <ResetPasswordForm />
        </div>
      } />
      <Route path="/marchepublics/974" element={<ReunionMarketsDirectory />} />
      <Route path="/marchepublics/974/:slug" element={<PublicMarketPage />} />
      <Route path="/*" element={
        !user ? (
          <div className={`min-h-screen ${isDark ? 'bg-gradient-to-br from-gray-900 via-gray-800 to-orange-900/20' : 'bg-gradient-to-br from-orange-50 via-orange-100 to-orange-200'} flex items-center justify-center p-4 transition-colors duration-200`}>
            {authMode === 'login' ? (
              <LoginForm onToggleMode={() => setAuthMode('signup')} />
            ) : (
              <SignupForm onToggleMode={() => setAuthMode('login')} />
            )}
          </div>
        ) : (
          <SubscriptionGate>
            <WorkspaceProvider>
              <AppShell />
            </WorkspaceProvider>
          </SubscriptionGate>
        )
      } />
    </Routes>
  );
}

function App() {
  return (
    <Router basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <AppContent />
    </Router>
  );
}

export default App;