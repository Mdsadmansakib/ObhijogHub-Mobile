import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, List, Text } from 'react-native-paper';
import { adminApi, staffApi } from '@/api';
import ScreenContainer from '@/components/ScreenContainer';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import Panel from '@/components/Panel';
import ErrorBanner from '@/components/ErrorBanner';
import StaffManager, { STAFF_ROLES } from '@/screens/staff/StaffManager';
import type { StaffRole, StaffUnit, StaffUserOut } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

const PAGE_SIZE = 20;

export default function AdminStaffScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [items, setItems] = useState<StaffUserOut[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [units, setUnits] = useState<StaffUnit[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('reviewer');
  const [unitId, setUnitId] = useState('');
  const [managed, setManaged] = useState<StaffUserOut | null>(null);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [staffData, unitData] = await Promise.all([
        staffApi.listStaff(token, PAGE_SIZE + 1, offset),
        adminApi.units(token, 50),
      ]);
      setHasMore(staffData.items.length > PAGE_SIZE);
      setItems(staffData.items.slice(0, PAGE_SIZE));
      setUnits(unitData.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [token, lang, offset]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function create() {
    if (!email.trim() || !password.trim()) return;
    const needsUnit = role === 'officer' || role === 'supervisor';
    if (needsUnit && !unitId) return;
    setBusy(true);
    setError('');
    setSecret('');
    try {
      const result = await staffApi.createStaff(
        { email: email.trim(), password, role, unit_id: needsUnit ? unitId : null },
        token,
      );
      setSecret(result.totp_setup_secret_once);
      setEmail('');
      setPassword('');
      setOffset(0);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  const needsUnit = role === 'officer' || role === 'supervisor';

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {items.length === 0 ? <Text style={styles.muted}>{t.noStaff}</Text> : null}
      {items.map((item) => (
        <List.Item
          key={item.id}
          title={item.email}
          accessibilityRole="button"
          onPress={() => setManaged(item)}
          right={(props) => <List.Icon {...props} icon="pencil-outline" />}
          description={`${statusLabel(item.role, lang)}${item.unit_id ? ` \u00b7 ${units.find((unit) => unit.id === item.unit_id)?.name ?? item.unit_id}` : ''}${item.active ? '' : ` \u00b7 ${t.inactive}`}`}
        />
      ))}
      {offset > 0 || hasMore ? (
        <View style={styles.row}>
          <Button
            compact
            mode="text"
            disabled={offset === 0}
            onPress={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            {t.previous}
          </Button>
          <Button compact mode="text" disabled={!hasMore} onPress={() => setOffset(offset + PAGE_SIZE)}>
            {t.moreStaff}
          </Button>
        </View>
      ) : null}

      {managed ? (
        <StaffManager
          key={managed.id}
          staff={managed}
          units={units}
          token={token}
          onClose={() => setManaged(null)}
          onSaved={load}
        />
      ) : null}

      <Panel>
        <Text variant="titleMedium">{t.createStaff}</Text>
        <TextField
          label={t.email}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextField label={t.password} value={password} onChangeText={setPassword} secureTextEntry />
        <ChoiceChips
          value={role}
          onChange={setRole}
          options={STAFF_ROLES.map((value) => ({
            value,
            label: statusLabel(value, lang),
          }))}
        />
        {needsUnit ? (
          <>
            <Text variant="titleSmall">{t.units}</Text>
            <ChoiceChips
              value={unitId}
              onChange={setUnitId}
              options={units.map((unit) => ({ value: unit.id, label: unit.name }))}
            />
          </>
        ) : null}
        <Button
          mode="contained"
          onPress={create}
          loading={busy}
          disabled={busy || !email.trim() || !password.trim() || (needsUnit && !unitId)}
        >
          {t.createStaff}
        </Button>
        {secret ? (
          <View style={styles.secretBox}>
            <Text style={styles.muted}>{t.secret}</Text>
            <Text selectable style={styles.secretText}>
              {secret}
            </Text>
            <Button mode="text" compact onPress={() => setSecret('')}>
              {t.hideSecret}
            </Button>
          </View>
        ) : null}
      </Panel>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 12, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secretBox: { backgroundColor: colors.primaryLight, borderRadius: 8, padding: 10, gap: 4, marginTop: 6 },
  secretText: { fontWeight: '700', fontSize: 15 },
});
