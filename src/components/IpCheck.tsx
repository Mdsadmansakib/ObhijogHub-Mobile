import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { securityApi } from '@/api';
import type { VisitorCheck } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import LinkText from '@/components/LinkText';
import Section from '@/components/Section';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { ipCheckText } from '@/i18n/security.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

const statusColor = { green: colors.success, yellow: colors.warning, red: colors.critical, grey: colors.textMuted };

function maskIp(ip: string): string {
  return ip.includes('.') ? `${ip.split('.').slice(0, 2).join('.')}.×.×` : `${ip.split(':').slice(0, 3).join(':')}:…`;
}

function List({ title, items, empty }: { title: string; items: readonly string[]; empty: string }) {
  return (
    <View>
      <Text variant="titleSmall">{title}</Text>
      {items.length ? items.map((item) => <Text key={item}>{`• ${item}`}</Text>) : <Text style={styles.muted}>{empty}</Text>}
    </View>
  );
}

/** Runs only when asked, because it sends the person's IP address to Shodan. */
export default function IpCheck() {
  const { lang } = useLanguage();
  const t = ipCheckText[lang];
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<VisitorCheck | null>(null);
  const [showIp, setShowIp] = useState(false);

  function check() {
    setResult(null);
    setShowIp(false);
    run(async () => setResult(await securityApi.visitorCheck()));
  }

  return (
    <Section title={t.title} icon="shield-search">
      <Text>{t.intro}</Text>
      <Text style={styles.muted}>{t.thirdPartyNotice}</Text>
      <Button mode="contained" onPress={check} loading={busy} disabled={busy}>
        {t.check}
      </Button>
      <ErrorBanner message={error} />
      {result ? <Report result={result} showIp={showIp} onToggleIp={() => setShowIp(!showIp)} /> : null}
    </Section>
  );
}

function Report({ result, showIp, onToggleIp }: { result: VisitorCheck; showIp: boolean; onToggleIp: () => void }) {
  const { lang } = useLanguage();
  const t = ipCheckText[lang];
  const { status, ip } = result;
  const message = {
    green: result.listed === false ? t.notListedMessage : t.greenMessage,
    yellow: t.yellowMessage(result.ports.length),
    red: t.redMessage(result.vulnerabilities.length),
    grey: ip ? t.greyMessage : t.noPublicIp,
  }[status];
  const advice = { green: t.generalRecommendations, yellow: t.yellowRecommendations, red: t.redRecommendations };

  return (
    <View style={styles.report} accessibilityLiveRegion="polite">
      <Text variant="titleMedium" style={{ color: statusColor[status] }}>
        {t[status]}
      </Text>
      <Text>{message}</Text>
      {status === 'grey' ? null : (
        <>
          <Text style={styles.muted}>{t.reportIntro}</Text>
          <Text>{`${t.publicIp}: ${ip ? (showIp ? ip : maskIp(ip)) : t.notAvailable}`}</Text>
          {ip ? (
            <Button mode="text" compact style={styles.start} onPress={onToggleIp}>
              {showIp ? t.maskIp : t.revealIp}
            </Button>
          ) : null}
          <Text>{`${t.checkedAt}: ${dateTime(result.checked_at, lang)}`}</Text>
          <LinkText url={result.source_url} label={`${t.source}: ${result.source}`} />
          <List title={t.detectedPorts} items={result.ports.map((port) => `${t.port} ${port}`)} empty={t.noPorts} />
          <List
            title={t.services}
            items={result.services.map((service) => `${t.port} ${service.port}: ${service.name}`)}
            empty={t.servicesUnavailable}
          />
          <List title={t.cpes} items={result.cpes} empty={t.noneListed} />
          <List title={t.tags} items={result.tags} empty={t.noneListed} />
          <List title={t.hostnames} items={result.hostnames} empty={t.noneListed} />
          <Text variant="titleSmall">{t.vulnerabilities}</Text>
          {result.vulnerabilities.length ? (
            <>
              <Text style={styles.caution}>{t.cveCaution}</Text>
              {result.vulnerabilities.map((cve) => (
                <LinkText key={cve} url={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve)}`} label={cve} />
              ))}
            </>
          ) : (
            <Text style={styles.muted}>{t.noneListed}</Text>
          )}
          <List title={t.recommendations} items={advice[status]} empty="" />
          <Text variant="titleSmall">{t.meaning}</Text>
          <Text style={styles.muted}>{t.limitation}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted },
  report: { gap: 8 },
  start: { alignSelf: 'flex-start' },
  caution: { color: colors.warning, backgroundColor: colors.warningLight, padding: 12, borderRadius: 12 },
});
