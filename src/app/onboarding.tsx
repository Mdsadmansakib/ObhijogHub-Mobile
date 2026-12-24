import React, { useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Button, Checkbox, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import DistrictField from '@/components/DistrictField';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { citizenApi } from '@/api';
import type { Extraction } from '@/api/types';
import { onboardingText } from '@/i18n/auth.locale';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function OnboardingScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = onboardingText[lang];
  const { session, completeOnboarding } = useCitizenAuth();
  const [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [extraction, setExtraction] = useState<Extraction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [nid, setNid] = useState('');
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [reviewed, setReviewed] = useState(false);

  async function pick(fromCamera: boolean) {
    setError('');
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t.chooseFile);
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'] });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
      setError(t.documentSize);
      return;
    }
    setImage(asset);
  }

  async function extract() {
    if (!image || !session) {
      setError(t.chooseFile);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      // Expo's fetch needs a real file object; the older { uri, name, type } form is refused.
      const file = Platform.OS === 'web' ? await (await fetch(image.uri)).blob() : new File(image.uri);
      form.append('file', file as Blob, image.fileName || 'nid-document.jpg');
      const data = await citizenApi.extract(form, session.token);
      setExtraction(data);
      setNid(data.extracted_nid || '');
      setName(data.extracted_name || '');
      setDob(data.extracted_date_of_birth || '');
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!extraction || !session || !reviewed) return;
    setBusy(true);
    setError('');
    try {
      await citizenApi.confirm(
        {
          document_id: extraction.document_id,
          confirmed_nid: nid.trim(),
          full_name: name.trim(),
          phone: phone.trim(),
          date_of_birth: dob.trim(),
          district: district.trim(),
        },
        session.token,
      );
      completeOnboarding();
      router.replace('/account');
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text style={styles.intro}>{t.intro}</Text>

      {!extraction ? (
        <>
          <View style={styles.callout}>
            <Text style={styles.calloutTitle}>{t.local}</Text>
            <Text style={styles.calloutBody}>{t.warning}</Text>
          </View>
          <Text style={styles.hint}>{t.uploadHint}</Text>
          {image ? <Image source={{ uri: image.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel={t.pickImage} /> : null}
          <View style={styles.row}>
            <Button mode="outlined" onPress={() => pick(false)}>
              {t.pickImage}
            </Button>
            <Button mode="outlined" onPress={() => pick(true)}>
              {t.takePhoto}
            </Button>
          </View>
          <ErrorBanner message={error} />
          <Button mode="contained" onPress={extract} loading={busy} disabled={busy || !image} style={styles.submit}>
            {busy ? t.busy : t.extract}
          </Button>
        </>
      ) : (
        <>
          <Text style={styles.warning}>{extraction.ocr_status === 'candidate_found' ? t.warning : t.ocrMiss}</Text>

          <Text variant="titleSmall" style={styles.fieldsetTitle}>
            {t.suggestions}
          </Text>
          <TextField
            label={t.confirm}
            value={nid}
            onChangeText={setNid}
            keyboardType="numeric"
            style={styles.input}
          />
          <Text style={styles.hint}>
            {t.candidate}: {extraction.extracted_nid || '\u2014'}
          </Text>
          <TextField label={t.name} value={name} onChangeText={setName} style={styles.input} />
          <TextField
            label={`${t.dob} (YYYY-MM-DD)`}
            value={dob}
            onChangeText={setDob}
            placeholder="1995-04-23"
            style={styles.input}
          />

          <Button mode="text" onPress={() => { setExtraction(null); setImage(null); setError(''); }}>
            {t.replace}
          </Button>

          <Text variant="titleSmall" style={styles.fieldsetTitle}>
            {t.manual}
          </Text>
          <TextField
            label={t.phone}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            style={styles.input}
          />
          <DistrictField value={district} onChange={setDistrict} />

          <Checkbox.Item
            label={t.confirmIdentity}
            status={reviewed ? 'checked' : 'unchecked'}
            onPress={() => setReviewed(!reviewed)}
          />

          <ErrorBanner message={error} />

          <Button
            mode="contained"
            onPress={finish}
            loading={busy}
            disabled={busy || !reviewed || !nid || !name || !dob || !phone || !district}
            style={styles.submit}
          >
            {busy ? t.busy : t.finish}
          </Button>
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted, marginBottom: 4 },
  callout: { backgroundColor: colors.primaryLight, borderRadius: 10, padding: 12, gap: 4 },
  calloutTitle: { fontWeight: '700', color: colors.primaryDark },
  calloutBody: { color: colors.textMuted, fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 12 },
  preview: { width: '100%', height: 180, borderRadius: 8, backgroundColor: colors.border },
  row: { gap: 10 },
  submit: { marginTop: 8 },
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 10, borderRadius: 8 },
  fieldsetTitle: { marginTop: 8 },
  input: { marginTop: 2 },
});
