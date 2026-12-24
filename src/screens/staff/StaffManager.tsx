import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';
import { adminApi } from '@/api';
import type { StaffRole, StaffUnit, StaffUserOut } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import CopyField from '@/components/CopyField';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

export const STAFF_ROLES = ['reviewer', 'officer', 'supervisor', 'volunteer', 'administrator'] as const;

type Props = {
  staff: StaffUserOut;
  units: StaffUnit[];
  token: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

/** Change one staff account's role, unit or access, or give new sign-in details. */
export default function StaffManager({ staff, units, token, onClose, onSaved }: Props) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const s = staffText[lang];
  const { busy, error, run } = useAction();
  const [role, setRole] = useState<StaffRole>(staff.role);
  const [unitId, setUnitId] = useState(staff.unit_id ?? '');
  const [active, setActive] = useState(staff.active);
  const [password, setPassword] = useState('');
  const [secret, setSecret] = useState('');
  const needsUnit = role === 'officer' || role === 'supervisor';

  return (
    <Panel>
      <View style={styles.row}>
        <Text variant="titleMedium" style={styles.flex}>
          {`${t.manageStaff}: ${staff.email}`}
        </Text>
        <Button compact mode="text" onPress={onClose}>
          {common[lang].close}
        </Button>
      </View>
      <ErrorBanner message={error} />
      <ChoiceChips
        value={role}
        onChange={setRole}
        options={STAFF_ROLES.map((value) => ({ value, label: statusLabel(value, lang) }))}
      />
      {needsUnit ? (
        <ChoiceChips
          value={unitId}
          onChange={setUnitId}
          options={units.map((unit) => ({ value: unit.id, label: unit.name }))}
        />
      ) : null}
      <Checkbox.Item
        label={s.active}
        status={active ? 'checked' : 'unchecked'}
        onPress={() => setActive(!active)}
      />
      <Text style={styles.muted}>{t.signedOutNote}</Text>
      <Button
        mode="contained"
        loading={busy}
        disabled={busy || (needsUnit && !unitId)}
        onPress={() =>
          run(async () => {
            await adminApi.updateStaff(staff.id, { active, role, unit_id: needsUnit ? unitId : null }, token);
            await onSaved();
          })
        }
      >
        {t.saveChanges}
      </Button>

      <TextField label={t.newPassword} value={password} onChangeText={setPassword} secureTextEntry />
      <Button
        mode="outlined"
        loading={busy}
        disabled={busy || password.length < 12}
        onPress={() =>
          run(async () => {
            const result = await adminApi.resetStaff(staff.id, password, token);
            setPassword('');
            setSecret(result.totp_setup_secret_once);
          })
        }
      >
        {t.resetAccess}
      </Button>
      {secret ? <CopyField label={s.secret} value={secret} /> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  muted: { color: colors.textMuted, fontSize: 12 },
});
