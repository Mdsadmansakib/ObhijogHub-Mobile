import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, List, Text } from 'react-native-paper';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import Panel from '@/components/Panel';
import ChoiceChips from '@/components/ChoiceChips';
import ErrorBanner from '@/components/ErrorBanner';
import { adminApi } from '@/api';
import type { ReadyCase, StaffUnit } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { districtLabel } from '@/i18n/districts';
import { featureText } from '@/i18n/features.locale';
import { serverText } from '@/i18n/serverText';
import { statusLabel } from '@/i18n/statusLabels';
import { staffText } from '@/i18n/staff.locale';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

const PAGE_SIZE = 20;

export default function AdminUnitsScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';
  const [units, setUnits] = useState<StaffUnit[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [name, setName] = useState('');
  const [pilotEnabled, setPilotEnabled] = useState(false);
  const f = featureText[lang];
  const [ready, setReady] = useState<ReadyCase[]>([]);
  const [routeCaseId, setRouteCaseId] = useState('');
  const [routeUnitId, setRouteUnitId] = useState('');
  const [routeReason, setRouteReason] = useState('');
  const [routeResult, setRouteResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [data, readyCases] = await Promise.all([
        adminApi.units(token, PAGE_SIZE + 1, offset),
        adminApi.readyToRoute(token),
      ]);
      setReady(readyCases.items);
      setHasMore(data.items.length > PAGE_SIZE);
      setUnits(data.items.slice(0, PAGE_SIZE));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [token, lang, offset]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await adminApi.createUnit(name.trim(), pilotEnabled, token);
      setName('');
      setPilotEnabled(false);
      setOffset(0);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function route() {
    if (!routeCaseId.trim() || !routeUnitId.trim() || routeReason.trim().length < 5) return;
    setBusy(true);
    setError('');
    setRouteResult('');
    try {
      const result = await adminApi.routeCase(routeCaseId.trim(), routeUnitId.trim(), routeReason.trim(), token);
      setRouteResult(result.notice ? serverText(result.notice, lang) : t.routeSaved);
      setRouteCaseId('');
      setRouteReason('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {units.map((unit) => (
        <List.Item key={unit.id} title={unit.name} description={unit.pilot_enabled ? t.pilotOn : t.pilotOff} />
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
            {t.moreUnits}
          </Button>
        </View>
      ) : null}

      <Panel>
        <Text variant="titleMedium">{t.addUnit}</Text>
        <TextField label={t.unitName} value={name} onChangeText={setName} />
        <Checkbox.Item
          label={t.pilotOn}
          status={pilotEnabled ? 'checked' : 'unchecked'}
          onPress={() => setPilotEnabled(!pilotEnabled)}
        />
        <Button mode="contained" onPress={create} loading={busy} disabled={busy || !name.trim()}>
          {t.add}
        </Button>
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.route}</Text>
        <Text style={styles.muted}>{t.routeNotice}</Text>
        <Text variant="titleSmall">{f.readyToRoute}</Text>
        {ready.length ? (
          <ChoiceChips
            value={routeCaseId}
            onChange={setRouteCaseId}
            options={ready.map((item) => ({
              value: item.id,
              label: [
                item.complaint_id,
                statusLabel(item.severity, lang),
                item.district ? districtLabel(item.district, lang) : '',
              ]
                .filter(Boolean)
                .join(' \u00b7 '),
            }))}
          />
        ) : (
          <Text style={styles.muted}>{f.noneReady}</Text>
        )}
        <Text variant="titleSmall">{t.units}</Text>
        <ChoiceChips
          value={routeUnitId}
          onChange={setRouteUnitId}
          options={units.map((unit) => ({ value: unit.id, label: unit.name }))}
        />
        <TextField label={t.reason} value={routeReason} onChangeText={setRouteReason} multiline />
        <Button
          mode="contained"
          onPress={route}
          loading={busy}
          disabled={busy || !routeCaseId.trim() || !routeUnitId.trim() || routeReason.trim().length < 5}
        >
          {t.route}
        </Button>
        {routeResult ? <Text style={styles.success}>{routeResult}</Text> : null}
      </Panel>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  muted: { fontSize: 12, color: colors.textMuted },
  success: { color: colors.success, fontSize: 13 },
});
