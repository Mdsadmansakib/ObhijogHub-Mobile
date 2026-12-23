import type { Credentials } from '../../../api/types';

export type SectionProps = {
  credentials: Credentials;
  citizenToken: string | null;
  onCaseChanged: () => void;
};
