import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Cloud, ArrowRight, ShieldCheck, Server, Cpu, Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const user = await login(email, password);
      toast.success(`Welcome back, ${user.name}!`);
      navigate('/');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-slate-950">
      {/* Left Arctic Showcase */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 p-12 flex-col justify-between text-white">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 w-80 h-80 rounded-full bg-sky-300/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/25">
            <Cloud className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight leading-none">NimbusLab</h1>
            <p className="text-xs text-blue-100 mt-1">ABES Engineering College • Mini IaaS</p>
          </div>
        </div>

        <div className="relative space-y-6 max-w-lg">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold border border-white/20">
            Cloud Hackathon 2026 — Problem 1
          </span>
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
            Simulated Cloud Infrastructure, Engineered with Precision.
          </h2>
          <p className="text-blue-100 text-base leading-relaxed">
            Manage 4 physical hosts, multi-tenant virtual machines, Best-Fit & First-Fit placement,
            atomic live migration, interval-based billing, consolidation, and auto-scaling from one unified console.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4">
            <div className="p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs">
              <Server className="w-5 h-5 text-sky-200 mb-2" />
              <p className="text-xl font-bold">4 Hosts</p>
              <p className="text-xs text-blue-100">96 vCPU • 128 GB</p>
            </div>
            <div className="p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs">
              <Cpu className="w-5 h-5 text-sky-200 mb-2" />
              <p className="text-xl font-bold">1.5x CPU</p>
              <p className="text-xs text-blue-100">No RAM Overcommit</p>
            </div>
            <div className="p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs">
              <Activity className="w-5 h-5 text-sky-200 mb-2" />
              <p className="text-xl font-bold">Live Meter</p>
              <p className="text-xs text-blue-100">₹3/vCPU • ₹0.50/GB</p>
            </div>
          </div>
        </div>

        <p className="relative text-xs text-blue-100/80">
          Simulation environment only — zero real VMs provisioned or real payments charged.
        </p>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-8">
          <div className="lg:hidden flex items-center gap-3 justify-center">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 flex items-center justify-center">
              <Cloud className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-extrabold text-blue-950 dark:text-white">NimbusLab</span>
          </div>

          <div className="arctic-card p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-extrabold text-blue-950 dark:text-white">Sign in to Console</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Enter your administrator or tenant credentials.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="label-text" htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@abes.ac.in"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-field"
                />
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full !mt-6">
                {submitting ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                New tenant team?{' '}
                <Link to="/register" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400">
                  Create tenant account
                </Link>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>Protected with bcrypt hashing, JWT & role-based tenant isolation</span>
          </div>
        </div>
      </div>
    </div>
  );
}
