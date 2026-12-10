import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { LoopLogo } from '@/components/shell/AppLayout';
import { Banner } from '@/components/ui/ai';
import { Button, TextField } from '@/components/ui/primitives';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { titleCase } from '@/lib/format';
import { useDemoMode } from '@/lib/queries';

const schema = z.object({ email: z.string().email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') });
type Form = z.infer<typeof schema>;

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2 text-h2 font-semibold text-ink"><span className="text-pine"><LoopLogo size={28} /></span>IdeaLoop AI</div>
        <div className="rounded-modal border border-line bg-surface p-6">
          <h1 className="mb-4 text-center text-display font-semibold tracking-[-0.01em]">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const demo = useDemoMode();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, setFocus, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });
  if (user) return <Navigate to={params.get('next') ?? '/'} replace />;
  const onSubmit = async (f: Form) => {
    setError(null);
    try {
      await login(f.email, f.password);
      nav(params.get('next') ?? '/', { replace: true });
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <AuthCard title="Sign in">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {error && <Banner tone="danger" title={error} />}
        <TextField label="Work email" type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <Button variant="primary" size="lg" type="submit" loading={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
        <Link to="/forgot-password" className="text-center text-small font-medium text-pine hover:underline">Forgot password?</Link>
      </form>
      {demo.data && demo.data.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="text-ui font-medium">Demo accounts</p>
          <p className="mb-2 text-small text-ink-muted">Pick a fictional person to fill in their email, then enter the demo password you set when seeding.</p>
          <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto">
            {demo.data.map((a) => (
              <button key={a.email} type="button" onClick={() => { setValue('email', a.email); setFocus('password'); }}
                className="flex items-center justify-between rounded-control px-2 py-1.5 text-left text-small hover:bg-pine-tint">
                <span>{a.fullName} <span className="text-ink-muted">· {a.department}</span></span>
                <span className="text-micro text-ink-muted">{a.roles.filter((r) => r !== 'EMPLOYEE').map(titleCase).join(', ') || 'Employee'}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email('Enter a valid email address.') })) });
  return (
    <AuthCard title="Reset password">
      {sent ? <Banner tone="success" title={sent}><Link to="/login" className="font-medium text-pine hover:underline">Back to sign in</Link></Banner> : (
        <form className="flex flex-col gap-4" onSubmit={handleSubmit(async (f) => setSent((await api.post<{ message: string }>('/auth/forgot-password', f)).message))} noValidate>
          <TextField label="Work email" type="email" error={errors.email?.message} {...register('email')} />
          <Button variant="primary" type="submit" loading={isSubmitting}>Send reset link</Button>
          <Link to="/login" className="text-center text-small font-medium text-pine hover:underline">Back to sign in</Link>
        </form>
      )}
    </AuthCard>
  );
}

const resetSchema = z.object({
  newPassword: z.string().min(10, 'Use at least 10 characters.').max(128, 'Use at most 128 characters.').regex(/[A-Za-z]/, 'Include a letter.').regex(/[0-9]/, 'Include a number.'),
  confirm: z.string(),
}).refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'The passwords do not match.' });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });
  const token = params.get('token');
  return (
    <AuthCard title="Choose a new password">
      {!token ? <Banner tone="danger" title="This reset link is incomplete.">Request a new link from the sign-in page.</Banner> : done ? <Banner tone="success" title={done}><Link to="/login" className="font-medium text-pine hover:underline">Sign in</Link></Banner> : (
        <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit(async (f) => {
          setError(null);
          try { setDone((await api.post<{ message: string }>('/auth/reset-password', { token, newPassword: f.newPassword })).message); } catch (e) { setError(errorText(e)); }
        })}>
          {error && <Banner tone="danger" title={error} />}
          <TextField label="New password" type="password" autoComplete="new-password" helper="10–128 characters with at least one letter and one digit." error={errors.newPassword?.message} {...register('newPassword')} />
          <TextField label="Repeat the password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
          <Button variant="primary" type="submit" loading={isSubmitting}>Update password</Button>
        </form>
      )}
    </AuthCard>
  );
}
