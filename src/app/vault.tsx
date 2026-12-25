import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, Divider, Text } from 'react-native-paper';
import { vaultApi, type VaultContents } from '@/api';
import type { Evidence, VaultCredentials } from '@/api/types';
import ConfirmDialog from '@/components/ConfirmDialog';
import CopyField from '@/components/CopyField';
import DownloadButton from '@/components/DownloadButton';
import ErrorBanner from '@/components/ErrorBanner';
import EvidenceFacts from '@/components/EvidenceFacts';
import EvidencePicture from '@/components/EvidencePicture';
import EvidenceUpload from '@/components/EvidenceUpload';
import LoadingView from '@/components/LoadingView';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { useModules } from '@/hooks/useModules';
import { useStartReport } from '@/hooks/useStartReport';
import { common } from '@/i18n/common';
import { count } from '@/i18n/features.locale';
import { trackText } from '@/i18n/track.locale';
import { vaultText } from '@/i18n/vault.locale';
import { getOpenCase, getOpenVault, setOpenVault, setVaultReport } from '@/storage/openCase';
import { colors } from '@/theme/colors';

export default function VaultScreen() {
  const { lang } = useLanguage();
  const [credentials, setCredentials] = useState(getOpenVault);
  const [notice, setNotice] = useState('');

  function show(next: VaultCredentials | null, message = '') {
    setOpenVault(next);
    setCredentials(next);
    setNotice(message);
  }

  if (credentials) return <OpenVault credentials={credentials} onClose={(message) => show(null, message)} />;
  return (
    <ScreenContainer>
      <Text>{vaultText[lang].intro}</Text>
      {notice ? <Text style={styles.success}>{notice}</Text> : null}
      <ClosedVault onOpen={show} />
    </ScreenContainer>
  );
}

function ClosedVault({ onOpen }: { onOpen: (credentials: VaultCredentials) => void }) {
  const { lang } = useLanguage();
  const t = vaultText[lang];
  const modules = useModules();
  const { busy, error, run } = useAction();
  const [code, setCode] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [created, setCreated] = useState<VaultCredentials | null>(null);
  const [saved, setSaved] = useState(false);

  if (created) {
    return (
      <Panel>
        <Text variant="titleMedium">{t.createdTitle}</Text>
        <Text style={styles.warning}>{t.createdBody}</Text>
        <CopyField label={t.code} value={created.vault_code} />
        <CopyField label={t.passphrase} value={created.passphrase} />
        <DownloadButton mode="contained" label={common[lang].accessPdf} download={() => vaultApi.accessCard(created)} />
        <Text style={styles.muted}>{common[lang].accessPdfNote}</Text>
        <Checkbox.Item label={t.saved} status={saved ? 'checked' : 'unchecked'} onPress={() => setSaved(!saved)} />
        <Button mode="contained" disabled={!saved} onPress={() => onOpen(created)}>
          {t.continue}
        </Button>
      </Panel>
    );
  }

  return (
    <>
      <Panel>
        <Text variant="titleMedium">{t.openTitle}</Text>
        <TextField label={t.code} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
        <TextField
          label={t.passphrase}
          value={passphrase}
          onChangeText={setPassphrase}
          secureTextEntry
          autoCapitalize="none"
        />
        <Button
          mode="contained"
          loading={busy}
          disabled={busy || !code.trim() || !passphrase.trim()}
          onPress={() =>
            run(async () => {
              const entered = { vault_code: code.trim().toUpperCase(), passphrase: passphrase.trim() };
              await vaultApi.open(entered);
              onOpen(entered);
            })
          }
        >
          {t.open}
        </Button>
      </Panel>
      <ErrorBanner message={error} />
      {modules.vault ? (
        <Panel>
          <Text variant="titleMedium">{t.newTitle}</Text>
          <Text>{t.newBody}</Text>
          <Button
            mode="outlined"
            disabled={busy}
            onPress={() =>
              run(async () => {
                const { vault_code, passphrase: secret } = await vaultApi.create();
                setCreated({ vault_code, passphrase: secret });
              })
            }
          >
            {t.create}
          </Button>
        </Panel>
      ) : null}
    </>
  );
}

function OpenVault({
  credentials,
  onClose,
}: {
  credentials: VaultCredentials;
  onClose: (message?: string) => void;
}) {
  const { lang } = useLanguage();
  const t = vaultText[lang];
  const modules = useModules();
  const startReport = useStartReport();
  const { busy, error, run } = useAction();
  const [contents, setContents] = useState<VaultContents | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<Evidence | 'vault' | null>(null);
  const [notice, setNotice] = useState('');
  const [openCase] = useState(getOpenCase);
  const [caseId, setCaseId] = useState(openCase?.complaint_id ?? '');
  const [casePassphrase, setCasePassphrase] = useState(openCase?.passphrase ?? '');

  const load = useCallback(async () => {
    const data = await vaultApi.open(credentials);
    setContents(data);
    setSelected((current) => current.filter((id) => data.items.some((item) => item.evidence_id === id)));
  }, [credentials]);

  useEffect(() => {
    run(load);
  }, [load, run]);

  if (!contents) {
    if (!error) return <LoadingView />;
    return (
      <ScreenContainer>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={() => run(load)}>
          {common[lang].retry}
        </Button>
        <Button onPress={() => onClose()}>{t.close}</Button>
      </ScreenContainer>
    );
  }

  const megabytes = (bytes: number) => count(Math.ceil(bytes / (1024 * 1024)), lang);
  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  return (
    <ScreenContainer>
      <Button mode="outlined" icon="lock-outline" onPress={() => onClose()}>
        {t.close}
      </Button>
      <ErrorBanner message={error} />
      {notice ? <Text style={styles.success}>{notice}</Text> : null}

      <Panel>
        <Text style={styles.muted}>{t.used(megabytes(contents.used_bytes), megabytes(contents.max_bytes))}</Text>
        {contents.items.length === 0 ? <Text>{t.empty}</Text> : null}
        {contents.items.map((item) => (
          <View key={item.evidence_id} style={styles.item}>
            <Checkbox.Item
              label={item.filename}
              accessibilityLabel={`${t.select}: ${item.filename}`}
              status={selected.includes(item.evidence_id) ? 'checked' : 'unchecked'}
              onPress={() => toggle(item.evidence_id)}
              style={styles.check}
            />
            <EvidenceFacts item={item} />
            {item.sanitised_copy_available ? (
              <EvidencePicture
                load={() => vaultApi.preview(credentials, item.evidence_id)}
                sensitive={item.possibly_explicit !== false}
              />
            ) : null}
            <View style={styles.row}>
              <Button compact disabled={busy} onPress={() => run(() => vaultApi.download(credentials, item))}>
                {t.download}
              </Button>
              <Button compact disabled={busy} textColor={colors.critical} onPress={() => setDeleting(item)}>
                {t.delete}
              </Button>
            </View>
            <Divider />
          </View>
        ))}
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.add}</Text>
        {modules.vault === false ? (
          <Text>{t.off}</Text>
        ) : (
          <EvidenceUpload
            upload={(file, options) => vaultApi.upload(credentials, file, options)}
            onUploaded={load}
          />
        )}
      </Panel>

      {contents.items.length ? (
        <Panel>
          <Text variant="titleMedium">{t.reportTitle}</Text>
          <Text style={styles.warning}>{t.reportNote}</Text>
          {selected.length === 0 ? (
            <Text>{t.reportHint}</Text>
          ) : (
            <>
              <Button
                mode="contained"
                onPress={() => {
                  setVaultReport(selected);
                  startReport();
                }}
              >
                {t.newReport(count(selected.length, lang))}
              </Button>
              <Text variant="titleSmall">{t.existing}</Text>
              <TextField
                label={trackText[lang].caseId}
                value={caseId}
                onChangeText={setCaseId}
                autoCapitalize="characters"
              />
              <TextField
                label={trackText[lang].passphrase}
                value={casePassphrase}
                onChangeText={setCasePassphrase}
                secureTextEntry
                autoCapitalize="none"
              />
              <Button
                mode="outlined"
                disabled={busy || !caseId.trim() || !casePassphrase.trim()}
                onPress={() =>
                  run(async () => {
                    const target = { complaint_id: caseId.trim().toUpperCase(), passphrase: casePassphrase.trim() };
                    const { moved } = await vaultApi.report(credentials, target, selected);
                    setNotice(t.moved(count(moved, lang)));
                    await load();
                  })
                }
              >
                {t.moveToCase}
              </Button>
            </>
          )}
        </Panel>
      ) : null}

      <Button textColor={colors.critical} disabled={busy} onPress={() => setDeleting('vault')}>
        {t.deleteVault}
      </Button>

      <ConfirmDialog
        visible={deleting !== null}
        title={deleting === 'vault' ? t.deleteVault : t.deleteTitle}
        body={deleting === 'vault' ? t.deleteVaultBody : t.deleteBody}
        confirmLabel={t.delete}
        onDismiss={() => setDeleting(null)}
        onConfirm={() =>
          run(async () => {
            if (deleting === 'vault') {
              await vaultApi.delete(credentials);
              onClose(t.deleted);
            } else if (deleting) {
              await vaultApi.deleteItem(credentials, deleting.evidence_id);
              await load();
            }
          })
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  item: { gap: 4 },
  check: { paddingHorizontal: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { fontSize: 12, color: colors.textMuted },
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 10, borderRadius: 12 },
  success: { color: colors.success, backgroundColor: colors.tealLight, padding: 12, borderRadius: 12 },
});
