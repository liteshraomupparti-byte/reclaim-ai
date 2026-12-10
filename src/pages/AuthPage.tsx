import { useSearchParams } from 'react-router-dom';
import { SignIn1, type AuthMode } from '@/components/ui/modern-stunning-sign-in';

export default function AuthPage() {
  const [params] = useSearchParams();
  const modeParam = params.get('mode');
  const initialMode: AuthMode =
    modeParam === 'register' || modeParam === 'forgot' ? modeParam : 'login';

  return <SignIn1 initialMode={initialMode} />;
}
