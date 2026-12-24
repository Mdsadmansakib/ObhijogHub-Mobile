import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useCitizenAuth } from '@/context/CitizenAuthContext';

/** Opens the report form. No account is needed unless the server asks a signed-in user for ID. */
export function useStartReport() {
  const router = useRouter();
  const { session } = useCitizenAuth();
  return useCallback(() => {
    if (session?.onboarding_required) router.navigate('/onboarding');
    else router.navigate('/create-report');
  }, [session, router]);
}
