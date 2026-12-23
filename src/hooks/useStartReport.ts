import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useCitizenAuth } from '@/context/CitizenAuthContext';

/** Opens whichever step stands between this person and the report form. */
export function useStartReport() {
  const router = useRouter();
  const { session } = useCitizenAuth();
  return useCallback(() => {
    if (!session) router.navigate({ pathname: '/citizen-auth', params: { intent: 'report' } });
    else if (session.onboarding_required) router.navigate('/onboarding');
    else router.navigate('/create-report');
  }, [session, router]);
}
