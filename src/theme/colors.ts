// Mirrors the web app's token layer (`ObhijogHub/apps/web/src/theme.css`, documented in DESIGN.md):
// electric blue for trusted actions, teal for protection, midnight for the public hero only,
// and warm colours reserved for genuine warnings and danger.
export const colors = {
  primary: '#155FCC',
  primaryDark: '#1557B0',
  primaryLight: '#E7F0FC',
  midnight: '#04181F',
  aqua: '#7DEDE2',
  onMidnight: '#C5D6DC',
  teal: '#0B7A6E',
  tealLight: '#DFF5F2',
  accent: '#B4511F',
  success: '#0B7A6E',
  warning: '#8A5A00',
  warningLight: '#FFF4DC',
  critical: '#A92F49',
  criticalLight: '#FBEAEE',
  background: '#F2FBFA',
  surface: '#FFFFFF',
  text: '#102A3A',
  textMuted: '#4C6770',
  border: '#CFE7E4',
  outline: '#7F9CA3',
};

export const radius = { control: 12, panel: 18, pill: 999 };

export const severityColor = (severity: string): string => {
  switch (severity) {
    case 'Critical':
      return colors.critical;
    case 'High':
      return colors.accent;
    case 'Medium':
      return colors.warning;
    default:
      return colors.success;
  }
};
