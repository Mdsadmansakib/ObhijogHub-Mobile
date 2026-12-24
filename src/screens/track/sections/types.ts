import type { CaseOut, Credentials } from '../../../api/types';

export type SectionProps = {
  credentials: Credentials;
  caseData: CaseOut;
  onCaseChanged: () => void;
};
