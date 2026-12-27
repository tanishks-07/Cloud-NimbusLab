import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Cloud, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    organizationName: '',
    department: 'CSE',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const user = await register(form);
      toast.success(`Tenant workspace created for ${user.name}!`);
      navigate('/');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFC] to-[#DBEAFE]/50 dark:from-slate-950 dark:via-slate-950 dark:to-blue-950/30">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 flex items-center justify-center shadow-sm">
            <Cloud className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-blue-950 dark:text-white leading-none">NimbusLab</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Tenant Registration</p>
          </div>
        </div>

        <div className="arctic-card p-8">
          <h2 className="text-xl font-extrabold text-blue-950 dark:text-white">Create Tenant Account</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
            Get your isolated cloud workspace for launching and managing virtual machines.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label-text">Full Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => handleChange('name', e.target.value)}
                placeholder="Aarav Sharma"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Organization / Lab Name</label>
              <input
                type="text"
                required
                value={form.organizationName}
                onChange={(e) => handleChange('organizationName', e.target.value)}
                placeholder="Robotics & Cloud Club"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Department</label>
              <select
                value={form.department}
                onChange={(e) => handleChange('department', e.target.value)}
                className="input-field"
              >
                <option value="CSE">CSE</option>
                <option value="CSE-AIML">CSE-AIML</option>
                <option value="CSE-DS">CSE-DS</option>
                <option value="IT">IT</option>
                <option value="ECE">ECE</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="label-text">Email Address</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="team@abes.ac.in"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => handleChange('password', e.target.value)}
                placeholder="Minimum 6 characters"
                className="input-field"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full !mt-6">
              {submitting ? 'Creating workspace...' : 'Register Tenant'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
