import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import LoadingView from '@/components/LoadingView';
import NewsSwitch from '@/components/NewsSwitch';
import { newsText } from '@/i18n/news.locale';
import { isStaffWatched, unwatchStaff, watchStaff } from '@/notifications/phoneNews';
import MenuItem from '@/components/MenuItem';
import Panel from '@/components/Panel';
import QueueRow from '@/components/QueueRow';
import ErrorBanner from '@/components/ErrorBanner';
import { reviewApi, policeApi } from '@/api';
import type { PoliceQueueItem } from '@/api/police';
import type { AppealSummary, QueueItem } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import DraftsPanel from '@/screens/staff/DraftsPanel';
import VolunteerPanel from '@/screens/staff/VolunteerPanel';
import { featureText } from '@/i18n/features.locale';
import { modulesText } from '@/i18n/modules.locale';
import { staffText } from '@/i18n/staff.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

const PAGE_SIZE = 20;

export default function StaffHomeScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const f = featureText[lang];
  const { session, loading, logout } = useStaffAuth();
  const [reviewQueue, setReviewQueue] = useState<QueueItem[] | null>(null);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueOffset, setQueueOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState<boolean | null>(null);
  const [appeals, setAppeals] = useState<AppealSummary[] | null>(null);
  const [policeAvailable, setPoliceAvailable] = useState<boolean | null>(null);
  const [policeQueue, setPoliceQueue] = useState<PoliceQueueItem[] | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [error, setError] = useState('');

  const isReviewer = session?.role === 'reviewer' || session?.role === 'administrator';
  const isOfficer = session?.role === 'officer' || session?.role === 'supervisor';
  const isAdmin = session?.role === 'administrator';

  const load = useCallback(async () => {
    if (!session) return;
    setError('');
    try {
      if (isReviewer) {
        const [data, pending] = await Promise.all([
          reviewApi.queue(session.token, {
            limit: PAGE_SIZE,
            offset: queueOffset,
            q: search.trim() || undefined,
            severity: severityFilter || undefined,
            overdue: overdueOnly === null ? undefined : overdueOnly,
          }),
          reviewApi.appeals('pending', session.token),
        ]);
        setReviewQueue(data.items);
        setQueueTotal(data.total);
        setAppeals(pending.items);
      }
      if (isOfficer) {
        const status = await policeApi.status(session.token);
        setPoliceAvailable(status.available_to_you);
        if (status.available_to_you) {
          const data = await policeApi.queue(session.token, showClosed);
          setPoliceQueue(data.items);
        }
      }
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [session, isReviewer, isOfficer, lang, queueOffset, search, severityFilter, overdueOnly, showClosed]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session) return loading ? <LoadingView /> : <Redirect href="/staff/login" />;

  async function signOut() {
    // Leave first: clearing the session while this screen is mounted would redirect to sign-in.
    router.replace('/');
    await logout();
  }

  function clearFilters() {
    setSearch('');
    setSeverityFilter('');
    setOverdueOnly(null);
    setQueueOffset(0);
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{statusLabel(session.role, lang)}</Text>
      <ErrorBanner message={error} />

      {isReviewer ? (
        <View style={styles.section}>
          <Text variant="titleMedium">{t.reviewerQueue}</Text>
          <TextField
            dense
            label={t.search}
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setQueueOffset(0);
            }}
          />
          <ChoiceChips
            value={severityFilter}
            onChange={(value) => {
              setSeverityFilter(value);
              setQueueOffset(0);
            }}
            options={[
              { value: '', label: t.all },
              ...['Critical', 'High', 'Medium', 'Low'].map((value) => ({ value, label: statusLabel(value, lang) })),
            ]}
          />
          <View style={styles.row}>
            <Chip
              mode={overdueOnly === true ? 'flat' : 'outlined'}
              style={overdueOnly === true ? undefined : styles.filterOff}
              selected={overdueOnly === true}
              onPress={() => {
                setOverdueOnly(overdueOnly === true ? null : true);
                setQueueOffset(0);
              }}
            >
              {t.onlyOverdue}
            </Chip>
            <Button compact mode="text" onPress={clearFilters}>
              {t.clearFilters}
            </Button>
          </View>

          {reviewQueue?.length === 0 ? <Text style={styles.muted}>{t.noMatches}</Text> : null}
          {reviewQueue?.map((item) => (
            <QueueRow
              key={item.id}
              title={item.title}
              caption={item.complaint_id}
              severity={item.severity}
              status={item.status}
              detail={
                item.status === 'Submitted'
                  ? [
                      item.review_due_at ? `${t.due}: ${dateTime(item.review_due_at, lang)}` : t.noTarget,
                      item.review_escalated_at ? t.escalated : '',
                    ]
                      .filter(Boolean)
                      .join(' \u00b7 ')
                  : undefined
              }
              alert={item.status === 'Submitted' && item.review_overdue ? t.overdue : undefined}
              onPress={() => router.push({ pathname: '/staff/reviewer-case/[caseId]', params: { caseId: item.id } })}
            />
          ))}
          {queueTotal > PAGE_SIZE ? (
            <View style={styles.row}>
              <Button
                compact
                mode="text"
                disabled={queueOffset === 0}
                onPress={() => setQueueOffset(Math.max(0, queueOffset - PAGE_SIZE))}
              >
                {t.previous}
              </Button>
              <Text
                style={styles.muted}
              >{`${t.page} ${Math.floor(queueOffset / PAGE_SIZE) + 1} ${t.of} ${Math.ceil(queueTotal / PAGE_SIZE)}`}</Text>
              <Button
                compact
                mode="text"
                disabled={queueOffset + PAGE_SIZE >= queueTotal}
                onPress={() => setQueueOffset(queueOffset + PAGE_SIZE)}
              >
                {t.next}
              </Button>
            </View>
          ) : null}

          <DraftsPanel token={session.token} isAdmin={isAdmin} />

          <Text variant="titleMedium" style={styles.subheading}>
            {t.appeals}
          </Text>
          {appeals?.length === 0 ? <Text style={styles.muted}>{t.noAppeals}</Text> : null}
          {appeals?.map((item) => (
            <QueueRow
              key={item.id}
              title={item.complaint_id || item.id}
              caption={dateTime(item.submitted_at, lang)}
              onPress={() => router.push({ pathname: '/staff/appeal/[appealId]', params: { appealId: item.id } })}
            />
          ))}
        </View>
      ) : null}

      {isOfficer ? (
        <View style={styles.section}>
          <Text variant="titleMedium">{t.policeQueue}</Text>
          {policeAvailable ? (
            <ChoiceChips
              value={showClosed ? 'closed' : 'open'}
              onChange={(value) => setShowClosed(value === 'closed')}
              options={[
                { value: 'open', label: f.openCases },
                { value: 'closed', label: f.closedCases },
              ]}
            />
          ) : null}
          {policeAvailable === false ? (
            <Text style={styles.muted}>{t.pilotDisabled}</Text>
          ) : (
            <>
              {policeQueue?.length === 0 ? <Text style={styles.muted}>{t.noCases}</Text> : null}
              {policeQueue?.map((item) => (
                <QueueRow
                  key={item.id}
                  title={item.complaint_id}
                  severity={item.severity}
                  status={item.status}
                  detail={
                    item.claim_due_at && !item.claim_overdue
                      ? `${f.claimDue}: ${dateTime(item.claim_due_at, lang)}`
                      : undefined
                  }
                  alert={
                    item.claim_overdue
                      ? [
                          f.claimOverdue,
                          item.escalation_level === 2
                            ? f.escalatedDistrict
                            : item.escalation_level === 1
                              ? f.escalatedSupervisor
                              : '',
                        ]
                          .filter(Boolean)
                          .join(' \u00b7 ')
                      : undefined
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/staff/police-case/[caseId]',
                      params: { caseId: item.id },
                    })
                  }
                />
              ))}
            </>
          )}
        </View>
      ) : null}

      {session.role === 'volunteer' ? <VolunteerPanel token={session.token} /> : null}

      {isAdmin ? (
        <View style={styles.section}>
          <Text variant="titleMedium">{t.adminTools}</Text>
          <Panel style={styles.tools}>
            <MenuItem title={t.units} icon="office-building-outline" onPress={() => router.push('/staff/admin/units')} />
            <MenuItem title={t.staffList} icon="account-group-outline" onPress={() => router.push('/staff/admin/staff')} />
            <MenuItem title={t.support} icon="phone-outline" onPress={() => router.push('/staff/admin/support')} />
            <MenuItem title={t.audit} icon="file-document-outline" onPress={() => router.push('/staff/admin/audit')} />
            <MenuItem title={t.analytics} icon="chart-bar" onPress={() => router.push('/staff/admin/analytics')} />
            <MenuItem title={t.responseTargets} icon="timer-outline" onPress={() => router.push('/staff/admin/response-targets')} />
            <MenuItem title={modulesText[lang].title} icon="toggle-switch-outline" onPress={() => router.push('/staff/admin/modules')} />
            <MenuItem title={f.automation} icon="calendar-clock-outline" onPress={() => router.push('/staff/admin/automation')} />
            <MenuItem title={f.rules} icon="scale-balance" onPress={() => router.push('/staff/admin/rules')} />
          </Panel>
        </View>
      ) : null}

      {session.role === 'volunteer' ? null : (
        <NewsSwitch
          note={newsText[lang].staffNote}
          isOn={isStaffWatched}
          turnOn={() => watchStaff(session.token)}
          turnOff={unwatchStaff}
        />
      )}
      <Button mode="text" onPress={() => router.push('/staff/password')} style={styles.signOut}>
        {f.changePassword}
      </Button>
      <Button mode="outlined" onPress={signOut}>
        {t.signOut}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 8, gap: 10 },
  tools: { padding: 0, paddingVertical: 4, gap: 0 },
  filterOff: { backgroundColor: colors.surface },
  subheading: { marginTop: 16 },
  muted: { color: colors.textMuted },
  row: { flexWrap: 'wrap', flexDirection: 'row', gap: 8, alignItems: 'center' },
  signOut: { marginTop: 20 },
});
