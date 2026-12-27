import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import HostsPage from './pages/HostsPage';
import VMsPage from './pages/VMsPage';
import ProvisionVMPage from './pages/ProvisionVMPage';
import TenantsPage from './pages/TenantsPage';
import BillingPage from './pages/BillingPage';
import EventsPage from './pages/EventsPage';
import AutoScalingPage from './pages/AutoScalingPage';
import UtilisationPage from './pages/UtilisationPage';

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-500">Loading NimbusLab...</p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;
  return children;
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
              <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />

              <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                <Route index element={<DashboardPage />} />
                <Route path="hosts" element={<ProtectedRoute adminOnly><HostsPage /></ProtectedRoute>} />
                <Route path="vms" element={<VMsPage />} />
                <Route path="provision" element={<ProvisionVMPage />} />
                <Route path="tenants" element={<ProtectedRoute adminOnly><TenantsPage /></ProtectedRoute>} />
                <Route path="billing" element={<BillingPage />} />
                <Route path="events" element={<EventsPage />} />
                <Route path="autoscaling" element={<ProtectedRoute adminOnly><AutoScalingPage /></ProtectedRoute>} />
                <Route path="utilisation" element={<ProtectedRoute adminOnly><UtilisationPage /></ProtectedRoute>} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
