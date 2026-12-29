import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, readCachedProfile, useAuth } from './context/AuthContext';
import { AlertCircle } from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import { SettingsProvider } from './context/SettingsContext';

// Cada tela é um arquivo próprio: quem só quer ver a agenda não baixa o painel do
// admin. Para quem já está logado a agenda começa a baixar junto com o app.
const loadDashboard = () => import('./pages/Dashboard');
if (readCachedProfile()) loadDashboard().catch(() => {});
const Dashboard = lazy(loadDashboard);
const Login = lazy(() => import('./pages/Login'));
const Welcome = lazy(() => import('./pages/Welcome'));
const Landing = lazy(() => import('./pages/Landing'));
const Admin = lazy(() => import('./pages/Admin'));
const Profile = lazy(() => import('./pages/Profile'));

// Igual à tela de espera do index.html, para não piscar na troca.
const MiniLoader = () => (
  <div
    className="fixed inset-0 z-[9998] flex items-center justify-center"
    style={{ background: 'linear-gradient(160deg, #011a0d 0%, #022b15 50%, #011a0d 100%)' }}
  >
    <div className="w-[42px] h-[42px] rounded-full border-2 border-white/10 border-t-[#c8f020] animate-spin" />
  </div>
);

const ProtectedRoute = ({ children, adminOnly = false, staffOnly = false }: { children: React.ReactNode, adminOnly?: boolean, staffOnly?: boolean }) => {
  const { profile, loading } = useAuth();

  if (loading) return <MiniLoader />;
  if (!profile) return <Navigate to="/" replace />;
  if (adminOnly && profile.role !== 'admin') return <Navigate to="/dashboard" replace />;
  // Staff area: admins, professors, or members granted championship management.
  if (staffOnly && profile.role !== 'admin' && profile.role !== 'professor' && !profile.canManageChampionships) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

const AuthenticatedRedirect = ({ children }: { children: React.ReactNode }) => {
  const { profile, loading } = useAuth();

  if (loading) return <MiniLoader />;
  if (profile) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

const GlobalError = () => {
  const { error } = useAuth();
  if (!error) return null;

  return (
    <div className="px-4 py-6 sticky top-0 z-[9999] shadow-lg bg-amber-50 border-b border-amber-200">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-2xl shrink-0 shadow-sm bg-amber-100">
            <AlertCircle className="w-6 h-6 text-amber-600" />
          </div>
          <div className="flex-grow">
            <h3 className="text-lg font-black uppercase tracking-tight mb-2 text-amber-900">
              Aviso do Sistema
            </h3>
            <div className="text-sm font-medium whitespace-pre-wrap leading-relaxed mb-6 text-amber-800">
              {error}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => window.location.reload()}
                className="px-6 py-3 text-white font-black uppercase tracking-widest text-xs rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-2 bg-amber-600 hover:bg-amber-700"
              >
                Tentar Novamente
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const FooterAware = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const hideFooter = ['/dashboard', '/admin', '/profile'].some(p => location.pathname.startsWith(p));

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-grow">{children}</main>
      {!hideFooter && (
        <footer className="bg-white border-t py-6">
          <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-zinc-400 text-[10px] font-bold uppercase tracking-widest">
            <p>© {new Date().getFullYear()} Tennis FFC — Clube de Tênis Ferroviário</p>
            <p>
              Desenvolvido por{' '}
              <a
                href="https://wa.me/5515991334809"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-600 hover:text-emerald-700 transition-colors"
              >
                Marcelo Capelete
              </a>
            </p>
          </div>
        </footer>
      )}
    </div>
  );
};

// Conteúdo sempre em div simples: a visibilidade da tela não pode depender de uma
// animação terminar (já causou tela em branco).
const AppContent = () => (
  <div>
    <GlobalError />
    <Router basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <FooterAware>
        <Suspense fallback={<MiniLoader />}>
          <Routes>
            <Route path="/" element={<AuthenticatedRedirect><Landing /></AuthenticatedRedirect>} />
            <Route path="/welcome" element={<AuthenticatedRedirect><Welcome /></AuthenticatedRedirect>} />
            <Route path="/login" element={<AuthenticatedRedirect><Login /></AuthenticatedRedirect>} />
            <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute staffOnly><Admin /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </FooterAware>
    </Router>
  </div>
);

export default function App() {
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </SettingsProvider>
    </ErrorBoundary>
  );
}
