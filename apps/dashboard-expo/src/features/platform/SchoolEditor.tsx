/**
 * Create / edit one school tenant, ported from dashboard/src/pages/SuperAdmin/SchoolManagement.tsx:
 * Identity, Contact, Domains, Branding, Academic, About (plus Admins, Billing, SMS once the
 * school exists), "Tools & danger zone" (Download All Students, Rotate passwords), the initial
 * admin + free-trial block when creating, "Fix these before saving" and server field errors
 * mapped back onto their tab. Same endpoints and validation as the web (updateSchoolSchema /
 * createSchoolSchema, re-validated by the server).
 *
 * Create, update (with domain-change wording), rotate passwords: confirmed and single-flight
 * through the shared confirm gate. Images are uploaded only after the confirm.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  PROMOTION_VERSIONS,
  SCHOOL_BOARDS,
  SCHOOL_GENDERS,
  SCHOOL_MEDIUMS,
  SCHOOL_OWNERSHIPS,
  VALID_GROUPS,
  districts,
  formatSubjectGroups,
  getUpazilasByDistrict,
} from '@school/shared-schemas';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { DateInput } from '@/components/ui/DateInput';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { ChevronLeft, ChevronRight, Image as ImageIcon, Plus, Trash2 } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { appConfig } from '@/config/env';
import { mutationErrorMessage } from '@/features/admin/errors';
import { isApiError, type PickedFile, type PlatformSchool } from '@/lib/api';
import type { AcademicKey } from '@/lib/api/platform';
import { pickFiles } from '@/lib/files/pick-file';
import { usePlatformApi } from '@/session/ApiProvider';
import { resolveFileUrl } from '@/tenant/branding';
import { AdminsPanel, PasswordInput } from './AdminsPanel';
import { BillingEditor } from './BillingEditor';
import { Card, Grid } from './kit';
import { checkImage, previewUri, releasePreview } from './image-file';
import {
  IMAGE_RULES,
  MAX_BANNERS,
  PROMOTION_VERSION_LABELS,
  createEmptySchool,
  defaultTrialEnd,
  domainChanges,
  fieldLabel,
  formatMb,
  issuesToErrors,
  moveItem,
  orderedBannerKeys,
  pendingAssetKey,
  pendingBannerFiles,
  saveSchoolConfirm,
  savedBannerKeys,
  schoolPayload,
  tabForPath,
  toFormValues,
  trialEndsAtIso,
  validateAdminForm,
  validateSchoolForm,
  type BannerSlot,
  type EditorTab,
  type FieldErrors,
  type SchoolFormValues,
  type SchoolTextField,
} from './model';
import { platformSchemas } from './schemas';
import { CHANGED, type SaveBarState } from './save-bar';
import { SmsPanel } from './SmsPanel';
import { FallbackImage, SchoolLogo, usePlatformKey, type useConfirmGate } from './ui';

type Picked = { file: PickedFile; uri: string };

const ACADEMIC_FIELDS: readonly [AcademicKey, string, string][] = [
  ['grades', 'Grades', 'e.g. Class 3–12…'],
  ['ageRange', 'Ages', 'e.g. 8–18 years…'],
  ['enrollment', 'Students', 'e.g. 3,500 students…'],
  ['studentTeacherRatio', 'Students per teacher', 'e.g. 30:1…'],
  ['colors', 'Uniform colours', 'e.g. White & Navy Blue…'],
  ['campusArea', 'Campus area', 'e.g. 12 acres…'],
  ['playgroundArea', 'Playground area', 'e.g. 2 acres…'],
];

const enumOptions = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));
const DISTRICT_OPTIONS = districts.map((d) => ({ value: d.id, label: d.name }));

/** Placeholder for a banner/header image that is missing or failed to load. */
function ImageFallback() {
  return (
    <View className="h-full min-h-14 w-full items-center justify-center gap-1">
      <Icon icon={ImageIcon} size={20} color="mutedForeground" />
      <Text size="xs" color="mutedForeground">
        Image unavailable
      </Text>
    </View>
  );
}

function TextInputField({
  label,
  value,
  onChange,
  error,
  placeholder,
  hint,
  required,
  keyboardType,
  noCaps,
  multiline,
  changed,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'number-pad' | 'url';
  noCaps?: boolean;
  multiline?: boolean;
  /** Differs from what is saved: tinted. */
  changed?: boolean;
}) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      <Input
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={keyboardType}
        autoCapitalize={noCaps ? 'none' : undefined}
        autoCorrect={noCaps ? false : undefined}
        accessibilityLabel={label}
        className={changed ? CHANGED : undefined}
        multiline={multiline}
      />
    </Field>
  );
}

export function SchoolEditor({
  school,
  tab,
  onTab,
  confirm,
  onCreated,
  onDirtyChange,
  onBar,
  onErrorTabs,
  fill,
}: {
  /** null = creating a new school. */
  school: PlatformSchool | null;
  tab: EditorTab;
  onTab: (t: EditorTab) => void;
  confirm: ReturnType<typeof useConfirmGate>;
  onCreated: (id: number | null) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** The page's pinned save bar: what changed, Discard and Save (profile sections only). */
  onBar?: (bar: SaveBarState | null) => void;
  /** Sections holding a field with a mistake (marks in the page's section menu). */
  onErrorTabs?: (tabs: ReadonlySet<EditorTab>) => void;
  /** Billing: open with a paid year or a longer trial filled in. */
  fill?: string;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const creating = school === null;
  const baseline = useMemo(
    () => (school ? toFormValues(school, platformSchemas) : createEmptySchool()),
    [school],
  );
  const [values, setValues] = useState<SchoolFormValues>(baseline);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [logoFile, setLogoFile] = useState<Picked | null>(null);
  const [headerFile, setHeaderFile] = useState<Picked | null>(null);
  const [banners, setBanners] = useState<BannerSlot<Picked>[]>(() =>
    baseline.bannerUrls.map((k) => ({ kind: 'saved', key: k })),
  );
  const [admin, setAdmin] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const initialTrial = useRef(defaultTrialEnd());
  const [trialEndsAt, setTrialEndsAt] = useState(initialTrial.current);
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'saving'>('idle');
  const busy = confirm.gate.busy;

  // Reset only when the saved content changes (after save + refetch). A background refetch hands
  // back an equal school as a new object; keying on content keeps in-progress edits.
  const baselineSig = JSON.stringify(baseline);
  const lastSig = useRef(baselineSig);
  const saved = useRef(false);
  useEffect(() => {
    if (lastSig.current === baselineSig) return;
    // Someone else saved while this form has edits: keep the edits. Our own save always loads.
    const edited =
      JSON.stringify({ ...values, bannerUrls: savedBannerKeys(banners) }) !== lastSig.current ||
      !!logoFile ||
      !!headerFile ||
      pendingBannerFiles(banners).length > 0;
    if (edited && !saved.current) return;
    saved.current = false;
    lastSig.current = baselineSig;
    const next = JSON.parse(baselineSig) as SchoolFormValues;
    setValues(next);
    setBanners(next.bannerUrls.map((k) => ({ kind: 'saved', key: k })));
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the saved content changes
  }, [baselineSig]);

  // Revoke web object URLs for previews on unmount.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach(releasePreview), []);

  const bannerKeys = savedBannerKeys(banners);
  const dirty =
    JSON.stringify({ ...values, bannerUrls: bannerKeys }) !== JSON.stringify(baseline) ||
    !!logoFile ||
    !!headerFile ||
    pendingBannerFiles(banners).length > 0 ||
    (creating && (!!admin.username || !!admin.password || trialEndsAt !== initialTrial.current));
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const set = (field: SchoolTextField, v: string) => {
    setValues((prev) => ({ ...prev, [field]: v }));
    if (errors[field]) setErrors(({ [field]: _drop, ...rest }) => rest);
  };
  const setAcademic = (k: AcademicKey, v: string) =>
    setValues((prev) => ({ ...prev, academicProfile: { ...prev.academicProfile, [k]: v } }));
  const setDescription = (k: 'main' | 'sub', v: string) =>
    setValues((prev) => ({ ...prev, descriptions: { ...prev.descriptions, [k]: v } }));

  const changed = (k: SchoolTextField) => !creating && values[k] !== baseline[k];

  const errorTabs = new Set(Object.keys(errors).map(tabForPath));
  const errorList = Object.entries(errors);
  const upazilaOptions = useMemo(
    () =>
      values.district
        ? getUpazilasByDistrict(values.district).map((u) => ({ value: u.id, label: u.name }))
        : [],
    [values.district],
  );
  const selectedGroups = values.subjectGroups
    ? values.subjectGroups.split(', ').filter(Boolean)
    : [];

  const track = (uri: string) => {
    previews.current.push(uri);
    return uri;
  };
  const pickImage = async (kind: 'logo' | 'header') => {
    const file = (await pickFiles('image/*'))[0];
    if (!file) return;
    const uri = track(previewUri(file));
    const problem = await checkImage(file, uri, kind);
    const field = kind === 'logo' ? 'logo' : 'headerLogo';
    if (problem) {
      setErrors((e) => ({ ...e, [field]: problem }));
      toast.error(problem);
      return;
    }
    (kind === 'logo' ? setLogoFile : setHeaderFile)({ file, uri });
    set(field, pendingAssetKey(kind, file.name));
  };
  const pickBanners = async () => {
    const remaining = MAX_BANNERS - banners.length;
    if (remaining <= 0) {
      toast.error('Maximum 12 banners allowed');
      return;
    }
    const files = (await pickFiles('image/*', { multiple: true })).slice(0, remaining);
    const accepted: BannerSlot<Picked>[] = [];
    for (const file of files) {
      const uri = track(previewUri(file));
      const problem = await checkImage(file, uri, 'banner');
      if (problem) toast.error(problem);
      else accepted.push({ kind: 'pending', file: { file, uri } });
    }
    if (accepted.length) setBanners((prev) => [...prev, ...accepted]);
  };

  const fail = (errs: FieldErrors) => {
    setErrors(errs);
    const first = Object.entries(errs)[0];
    if (first) {
      onTab(tabForPath(first[0]));
      toast.error(`${fieldLabel(first[0])}: ${first[1]}`);
    }
  };

  const submit = () => {
    const form = { ...values, bannerUrls: bannerKeys };
    const errs: FieldErrors = {};
    if (!form.logo && !logoFile) errs.logo = 'Logo is required';
    const checked = validateSchoolForm(form, platformSchemas);
    if (!checked.ok) Object.assign(errs, checked.errors);
    let initialAdmin: { username: string; password: string } | null = null;
    let trialIso: string | null = null;
    if (creating) {
      const a = validateAdminForm(admin, platformSchemas);
      if (!a.ok) {
        for (const [k, v] of Object.entries(a.errors)) errs[`initialAdmin.${k}`] = v;
      } else initialAdmin = a.value;
      trialIso = trialEndsAtIso(trialEndsAt);
      if (!trialIso || Date.parse(trialIso) <= Date.now())
        errs.trialEndsAt = 'Trial end must be in the future';
    }
    if (Object.keys(errs).length || !checked.ok) {
      fail(errs);
      return;
    }
    setErrors({});
    const parsed = checked.value as Record<string, unknown>;
    const copy = saveSchoolConfirm(
      creating ? 'create' : 'update',
      form.name.trim(),
      domainChanges(creating ? null : baseline, form),
      { adminUsername: initialAdmin?.username, trialEnds: trialEndsAt },
    );
    const slots = [...banners];
    const logo = logoFile;
    const header = headerFile;
    confirm.ask(copy, async () => {
      try {
        setPhase('uploading');
        const uploadedLogo = logo ? await platform.uploadAsset('logo', logo.file) : null;
        const uploadedHeader = header ? await platform.uploadAsset('header', header.file) : null;
        const uploadedBanners: string[] = [];
        for (const p of pendingBannerFiles(slots))
          uploadedBanners.push(await platform.uploadAsset('banner', p.file));
        setPhase('saving');
        const payload = schoolPayload(parsed, {
          logo: uploadedLogo,
          header: uploadedHeader,
          bannerUrls: orderedBannerKeys(slots, uploadedBanners),
        });
        if (creating) {
          const { id } = await platform.createSchool({
            ...payload,
            initialAdmin,
            trialEndsAt: trialIso,
          });
          toast.success('School created successfully');
          onCreated(id);
        } else {
          await platform.updateSchool(school.id, payload);
          saved.current = true;
          toast.success('School updated successfully');
        }
        setLogoFile(null);
        setHeaderFile(null);
        await queryClient.invalidateQueries({ queryKey: key('schools') });
      } catch (e) {
        const issues = isApiError(e) ? e.details : [];
        const mapped = issuesToErrors(issues);
        if (Object.keys(mapped).length) fail(mapped);
        else toast.error(mutationErrorMessage(e, 'Failed to save school'));
      } finally {
        setPhase('idle');
      }
    });
  };

  const savingLabel =
    phase === 'uploading'
      ? 'Uploading…'
      : phase === 'saving'
        ? 'Saving…'
        : creating
          ? 'Create school'
          : 'Save changes';
  const logoUri = logoFile?.uri ?? resolveFileUrl(values.logo, appConfig.cdnUrl);
  const headerUri = headerFile?.uri ?? resolveFileUrl(values.headerLogo, appConfig.cdnUrl);

  const profileTab = !['admins', 'billing', 'sms'].includes(tab);

  // Changed profile fields, for the save bar ("2 unsaved changes").
  const formNow = { ...values, bannerUrls: bannerKeys } as Record<string, unknown>;
  const changes =
    Object.keys(formNow).filter(
      (k) =>
        JSON.stringify(formNow[k]) !==
        JSON.stringify((baseline as unknown as Record<string, unknown>)[k]),
    ).length +
    (logoFile ? 1 : 0) +
    (headerFile ? 1 : 0) +
    pendingBannerFiles(banners).length;
  const discard = () => {
    const next = JSON.parse(baselineSig) as SchoolFormValues;
    setValues(next);
    setBanners(next.bannerUrls.map((k) => ({ kind: 'saved', key: k })));
    setLogoFile(null);
    setHeaderFile(null);
    setErrors({});
  };
  const actions = useRef({ submit, discard });
  actions.current = { submit, discard };
  const working = busy || phase !== 'idle';
  useEffect(() => {
    // Billing and SMS report their own edits.
    if (!onBar || tab === 'billing' || tab === 'sms') return;
    onBar(
      creating || dirty
        ? {
            changes,
            creating,
            busy: working,
            label: savingLabel,
            submit: () => actions.current.submit(),
            discard: () => actions.current.discard(),
          }
        : null,
    );
  }, [onBar, tab, creating, dirty, changes, working, savingLabel]);
  useEffect(() => () => onBar?.(null), [onBar]);
  const errorKey = [...errorTabs].sort().join(',');
  useEffect(() => {
    onErrorTabs?.(new Set(errorKey ? (errorKey.split(',') as EditorTab[]) : []));
  }, [onErrorTabs, errorKey]);

  return (
    <View testID="school-editor">
      {errorList.length > 0 && profileTab ? (
        <View
          accessibilityRole="alert"
          testID="school-errors"
          className="mb-6 gap-1 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3"
        >
          <Text weight="semibold" className="text-[14px] text-red-800">
            {`Fix ${errorList.length === 1 ? 'this' : `these ${errorList.length}`} before saving:`}
          </Text>
          {errorList.map(([path, msg]) => (
            <Pressable
              key={path}
              onPress={() => onTab(tabForPath(path))}
              accessibilityRole="button"
            >
              <Text className="text-[14px] leading-5 text-red-800">
                <Text className="text-[14px] text-red-800 underline">{fieldLabel(path)}</Text>
                {`: ${msg}`}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {tab === 'admins' && school ? (
        <AdminsPanel schoolId={school.id} schoolName={school.name} confirm={confirm} />
      ) : tab === 'billing' && school ? (
        <BillingEditor
          schoolId={school.id}
          schoolName={school.name}
          confirm={confirm}
          fill={fill}
          onBar={onBar}
        />
      ) : tab === 'sms' && school ? (
        <SmsPanel schoolId={school.id} schoolName={school.name} confirm={confirm} onBar={onBar} />
      ) : (
        <View>
          <View className="gap-6">
            {tab === 'identity' ? (
              <View className="gap-6">
                {creating ? (
                  <Card
                    testID="school-initial-admin"
                    title="First admin and trial"
                    sub="The school signs in with this. You can add more admins later."
                  >
                    <Grid>
                      <TextInputField
                        label="Admin username"
                        value={admin.username}
                        onChange={(username) => setAdmin((a) => ({ ...a, username }))}
                        error={errors['initialAdmin.username']}
                        placeholder="e.g. school.admin"
                        noCaps
                      />
                      <Field label="Admin password" error={errors['initialAdmin.password']}>
                        <PasswordInput
                          label="Admin password"
                          value={admin.password}
                          onChangeText={(password) => setAdmin((a) => ({ ...a, password }))}
                          show={showPassword}
                          onToggle={() => setShowPassword((v) => !v)}
                          placeholder="At least 6 characters"
                        />
                      </Field>
                      <Field label="Free trial ends" error={errors.trialEndsAt}>
                        <DateInput
                          label="Free trial ends"
                          value={trialEndsAt}
                          onChange={setTrialEndsAt}
                        />
                      </Field>
                    </Grid>
                  </Card>
                ) : null}
                <Card
                  title="Identity"
                  sub="How the school is named on its website, results and papers."
                >
                  <View className="gap-5">
                    <TextInputField
                      label="School name (English)"
                      value={values.name}
                      changed={changed('name')}
                      onChange={(v) => set('name', v)}
                      error={errors.name}
                      placeholder="e.g. Dhaka Residential Model College…"
                      required
                    />
                    <TextInputField
                      label="School name (Bangla)"
                      value={values.nameBn}
                      changed={changed('nameBn')}
                      onChange={(v) => set('nameBn', v)}
                      error={errors.nameBn}
                    />
                    <Grid cols={3}>
                      <TextInputField
                        label="Short name"
                        value={values.shortName}
                        changed={changed('shortName')}
                        onChange={(v) => set('shortName', v)}
                        error={errors.shortName}
                        placeholder="e.g. DRMC…"
                      />
                      <TextInputField
                        label="EIIN"
                        value={values.eiin}
                        changed={changed('eiin')}
                        onChange={(v) => set('eiin', v.replace(/[^\d]/g, ''))}
                        error={errors.eiin}
                        keyboardType="number-pad"
                        placeholder="6 digits"
                      />
                      <TextInputField
                        label="Centre code"
                        value={values.centerCode}
                        changed={changed('centerCode')}
                        onChange={(v) => set('centerCode', v)}
                        error={errors.centerCode}
                      />
                      <TextInputField
                        label="School code"
                        value={values.schoolCode}
                        changed={changed('schoolCode')}
                        onChange={(v) => set('schoolCode', v)}
                        error={errors.schoolCode}
                      />
                      <TextInputField
                        label="Established in"
                        value={values.establishedIn}
                        changed={changed('establishedIn')}
                        onChange={(v) => set('establishedIn', v.replace(/[^\d]/g, ''))}
                        error={errors.establishedIn}
                        keyboardType="number-pad"
                      />
                      <TextInputField
                        label="Nationalised in"
                        value={values.nationalizedYear}
                        changed={changed('nationalizedYear')}
                        onChange={(v) => set('nationalizedYear', v)}
                        error={errors.nationalizedYear}
                      />
                    </Grid>
                  </View>
                </Card>
              </View>
            ) : null}

            {tab === 'contact' ? (
              <Card title="Contact" sub="Shown in the website footer and on its contact page.">
                <View className="gap-5">
                  <Grid>
                    <TextInputField
                      label="Phone"
                      value={values.phone}
                      changed={changed('phone')}
                      onChange={(v) => set('phone', v)}
                      error={errors.phone}
                      keyboardType="phone-pad"
                      placeholder="01XXXXXXXXX"
                      required
                    />
                    <TextInputField
                      label="Email"
                      value={values.email}
                      changed={changed('email')}
                      onChange={(v) => set('email', v)}
                      error={errors.email}
                      keyboardType="email-address"
                      placeholder="info@school.edu.bd"
                      noCaps
                      required
                    />
                    <Field label="District" error={errors.district} required>
                      <Select
                        label="District"
                        value={values.district || null}
                        placeholder="Select district…"
                        options={DISTRICT_OPTIONS}
                        invalid={!!errors.district}
                        onChange={(d) => {
                          setValues((prev) => ({ ...prev, district: d, upazila: '' }));
                          setErrors(({ district: _d, upazila: _u, ...rest }) => rest);
                        }}
                      />
                    </Field>
                    <Field label="Upazila" error={errors.upazila} required>
                      <Select
                        label="Upazila"
                        value={values.upazila || null}
                        placeholder={
                          values.district ? 'Select upazila…' : 'Select a district first'
                        }
                        options={upazilaOptions}
                        disabled={!values.district}
                        invalid={!!errors.upazila}
                        onChange={(u) => set('upazila', u)}
                      />
                    </Field>
                  </Grid>
                  <TextInputField
                    label="Postal address"
                    value={values.address}
                    changed={changed('address')}
                    onChange={(v) => set('address', v)}
                    error={errors.address}
                    multiline
                  />
                  <TextInputField
                    label="Google Maps embed link"
                    value={values.mapEmbedUrl}
                    changed={changed('mapEmbedUrl')}
                    onChange={(v) => set('mapEmbedUrl', v)}
                    error={errors.mapEmbedUrl}
                    noCaps
                    keyboardType="url"
                  />
                </View>
              </Card>
            ) : null}

            {tab === 'domains' ? (
              <Card
                title="Web address"
                sub="Where the school's website and app open, and the sign-in links on its site. Leave a link empty to hide it."
              >
                <View className="gap-5">
                  <Grid>
                    <TextInputField
                      label="Subdomain"
                      value={values.subdomain}
                      changed={changed('subdomain')}
                      onChange={(v) => set('subdomain', v)}
                      error={errors.subdomain}
                      placeholder="e.g. drmc…"
                      noCaps
                    />
                    <TextInputField
                      label="Custom domain"
                      value={values.customDomain}
                      changed={changed('customDomain')}
                      onChange={(v) => set('customDomain', v)}
                      error={errors.customDomain}
                      placeholder="e.g. drmc.edu.bd…"
                      noCaps
                      keyboardType="url"
                    />
                    <TextInputField
                      label="Results page"
                      value={values.resultsUrl}
                      changed={changed('resultsUrl')}
                      onChange={(v) => set('resultsUrl', v)}
                      error={errors.resultsUrl}
                      placeholder="Blank = /result, or full URL…"
                      noCaps
                      keyboardType="url"
                    />
                    <TextInputField
                      label="Teacher sign-in page"
                      value={values.teacherLoginUrl}
                      changed={changed('teacherLoginUrl')}
                      onChange={(v) => set('teacherLoginUrl', v)}
                      error={errors.teacherLoginUrl}
                      placeholder="e.g. https://drmc.edu.bd/teacher-login…"
                      noCaps
                      keyboardType="url"
                    />
                    <TextInputField
                      label="Student sign-in page"
                      value={values.studentLoginUrl}
                      changed={changed('studentLoginUrl')}
                      onChange={(v) => set('studentLoginUrl', v)}
                      error={errors.studentLoginUrl}
                      placeholder="e.g. https://drmc.edu.bd/student-login…"
                      noCaps
                      keyboardType="url"
                    />
                    <TextInputField
                      label="Google Analytics ID"
                      value={values.gaMeasurementId}
                      changed={changed('gaMeasurementId')}
                      onChange={(v) => set('gaMeasurementId', v)}
                      error={errors.gaMeasurementId}
                      placeholder="e.g. G-XXXXXXXXXX…"
                      noCaps
                    />
                  </Grid>
                </View>
              </Card>
            ) : null}

            {tab === 'branding' ? (
              <View className="gap-6">
                <Card title="Logos">
                  <Grid>
                    <Field
                      label="School logo"
                      error={errors.logo}
                      hint={`${IMAGE_RULES.logo.minWidth}–${IMAGE_RULES.logo.maxWidth}px square · max ${formatMb(IMAGE_RULES.logo.maxBytes)}`}
                    >
                      <AssetSlot
                        uri={logoUri}
                        kind="logo"
                        emptyLabel="Upload square logo"
                        selectedLabel="Logo selected"
                        detail="Square image for favicon & PDFs"
                        disabled={busy}
                        onPick={() => void pickImage('logo')}
                      />
                    </Field>
                    <Field
                      label="Website header logo"
                      error={errors.headerLogo}
                      hint={`≥${IMAGE_RULES.header.minWidth}×${IMAGE_RULES.header.minHeight}px · ≥${IMAGE_RULES.header.minAspect}:1 · max ${formatMb(IMAGE_RULES.header.maxBytes)}`}
                    >
                      <AssetSlot
                        uri={headerUri}
                        kind="header"
                        emptyLabel="Upload header logo"
                        selectedLabel="Header logo selected"
                        detail="Wide image for the public header"
                        disabled={busy}
                        onPick={() => void pickImage('header')}
                      />
                    </Field>
                  </Grid>
                </Card>
                <Card
                  title="Website banners"
                  sub={`${banners.length} of ${MAX_BANNERS} · the first one shows first on the website`}
                  right={
                    banners.length < MAX_BANNERS ? (
                      <Button
                        variant="outline"
                        icon={Plus}
                        label="Add banners"
                        disabled={busy}
                        onPress={() => void pickBanners()}
                      />
                    ) : undefined
                  }
                >
                  <View className="gap-4">
                    {banners.length ? (
                      <View className="flex-row flex-wrap gap-3">
                        {banners.map((slot, i) => {
                          const uri =
                            slot.kind === 'saved'
                              ? resolveFileUrl(slot.key, appConfig.cdnUrl)
                              : slot.file.uri;
                          return (
                            <View
                              key={
                                slot.kind === 'saved' ? `s-${slot.key}-${i}` : `p-${slot.file.uri}`
                              }
                              className="border-border bg-background w-full overflow-hidden rounded-lg border sm:w-[47%] lg:w-[31%]"
                            >
                              <View className="border-border flex-row items-center justify-between border-b px-2.5 py-1.5">
                                <Text size="xs" weight="semibold" tabular>
                                  Slide {i + 1}
                                  {i === 0 ? ' · First' : ''}
                                  {slot.kind === 'pending' ? ' · New' : ''}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Remove slide ${i + 1}`}
                                  disabled={busy}
                                  onPress={() => setBanners((b) => b.filter((_, j) => j !== i))}
                                  className="p-1"
                                >
                                  <Icon icon={Trash2} size={14} color="mutedForeground" />
                                </Pressable>
                              </View>
                              <View className="bg-muted/40 aspect-[16/10]">
                                <FallbackImage
                                  uri={uri}
                                  accessibilityIgnoresInvertColors
                                  resizeMode="cover"
                                  style={{ width: '100%', height: '100%' }}
                                  fallback={<ImageFallback />}
                                />
                              </View>
                              <View className="flex-row items-center justify-between px-2 py-1.5">
                                <Text size="xs" color="mutedForeground">
                                  {i === 0 ? 'Shows first on site' : `After slide ${i}`}
                                </Text>
                                <View className="flex-row gap-1">
                                  <Button
                                    variant="outline"
                                    size="icon-sm"
                                    icon={ChevronLeft}
                                    accessibilityLabel={`Move slide ${i + 1} earlier`}
                                    disabled={i === 0 || busy}
                                    onPress={() => setBanners((b) => moveItem(b, i, i - 1))}
                                  />
                                  <Button
                                    variant="outline"
                                    size="icon-sm"
                                    icon={ChevronRight}
                                    accessibilityLabel={`Move slide ${i + 1} later`}
                                    disabled={i === banners.length - 1 || busy}
                                    onPress={() => setBanners((b) => moveItem(b, i, i + 1))}
                                  />
                                </View>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void pickBanners()}
                        className="border-border bg-background items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10"
                      >
                        <Icon icon={ImageIcon} size={24} color="mutedForeground" />
                        <Text size="sm" weight="medium">
                          Add your first carousel slide
                        </Text>
                        <Text size="xs" color="mutedForeground" className="text-center">
                          Upload up to 12 landscape campus or school photos for the public header.
                        </Text>
                      </Pressable>
                    )}
                    <Text size="xs" color="mutedForeground">
                      Recommended: at least {IMAGE_RULES.banner.minWidth}×
                      {IMAGE_RULES.banner.minHeight}px landscape, max{' '}
                      {formatMb(IMAGE_RULES.banner.maxBytes)} per image.
                    </Text>
                    {errors.bannerUrls ? (
                      <Text size="xs" color="destructive">
                        {errors.bannerUrls}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              </View>
            ) : null}

            {tab === 'academic' ? (
              <View className="gap-6">
                <Card
                  title="Academic setup"
                  sub="These change how results and promotion work for this school."
                >
                  <View className="gap-5">
                    <Grid cols={3}>
                      <Field label="Medium" error={errors.medium}>
                        <Select
                          label="Medium"
                          value={values.medium || null}
                          placeholder="Select medium…"
                          options={enumOptions(SCHOOL_MEDIUMS)}
                          onChange={(v) => set('medium', v)}
                        />
                      </Field>
                      <Field label="Board" error={errors.board}>
                        <Select
                          label="Board"
                          value={values.board || null}
                          placeholder="Select board…"
                          options={enumOptions(SCHOOL_BOARDS)}
                          onChange={(v) => set('board', v)}
                        />
                      </Field>
                      <Field label="Ownership" error={errors.ownership}>
                        <Select
                          label="Ownership"
                          value={values.ownership || null}
                          placeholder="Select ownership…"
                          options={enumOptions(SCHOOL_OWNERSHIPS)}
                          onChange={(v) => set('ownership', v)}
                        />
                      </Field>
                      <Field label="School for" error={errors.gender}>
                        <Select
                          label="School for"
                          value={values.gender || null}
                          placeholder="Select…"
                          options={enumOptions(SCHOOL_GENDERS)}
                          onChange={(v) => set('gender', v)}
                        />
                      </Field>
                      <Field label="Promotion rules" error={errors.promotionVersion}>
                        <Select
                          label="Promotion rules"
                          value={values.promotionVersion}
                          options={PROMOTION_VERSIONS.map((v) => ({
                            value: v,
                            label: PROMOTION_VERSION_LABELS[v],
                          }))}
                          onChange={(v) => set('promotionVersion', v)}
                        />
                      </Field>
                    </Grid>
                    <Field label="Groups in classes 9 and 10" error={errors.subjectGroups}>
                      <View className="flex-row flex-wrap gap-4">
                        {VALID_GROUPS.map((g) => {
                          const on = selectedGroups.includes(g);
                          return (
                            <Checkbox
                              key={g}
                              checked={on}
                              label={g}
                              onChange={() => {
                                const next = on
                                  ? selectedGroups.filter((x) => x !== g)
                                  : [...selectedGroups, g];
                                set('subjectGroups', formatSubjectGroups(next.join(', ')) ?? '');
                              }}
                            />
                          );
                        })}
                      </View>
                    </Field>
                  </View>
                </Card>
                <Card title="At a glance" sub="Shown on the website's About page. Free text.">
                  <Grid cols={3}>
                    {ACADEMIC_FIELDS.map(([k, label, placeholder]) => (
                      <TextInputField
                        key={k}
                        label={label}
                        value={values.academicProfile[k]}
                        changed={
                          !creating && values.academicProfile[k] !== baseline.academicProfile[k]
                        }
                        onChange={(v) => setAcademic(k, v)}
                        error={errors[`academicProfile.${k}`]}
                        placeholder={placeholder}
                      />
                    ))}
                  </Grid>
                </Card>
              </View>
            ) : null}

            {tab === 'about' ? (
              <Card title="About" sub="The words on the school's website.">
                <View className="gap-5">
                  <TextInputField
                    label="Main description"
                    value={values.descriptions.main}
                    changed={!creating && values.descriptions.main !== baseline.descriptions.main}
                    onChange={(v) => setDescription('main', v)}
                    error={errors['descriptions.main']}
                    placeholder="Brief overview of history, mission, and academic excellence…"
                    multiline
                  />
                  <TextInputField
                    label="Short description"
                    value={values.descriptions.sub}
                    changed={!creating && values.descriptions.sub !== baseline.descriptions.sub}
                    onChange={(v) => setDescription('sub', v)}
                    error={errors['descriptions.sub']}
                    placeholder="Short highlight shown under cards or side panels…"
                    multiline
                  />
                </View>
              </Card>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

function AssetSlot({
  uri,
  kind,
  emptyLabel,
  selectedLabel,
  detail,
  disabled,
  onPick,
}: {
  uri: string | null;
  kind: 'logo' | 'header';
  emptyLabel: string;
  selectedLabel: string;
  detail: string;
  disabled: boolean;
  onPick: () => void;
}) {
  if (!uri) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPick}
        className="border-border bg-muted/30 items-center gap-2 rounded-lg border border-dashed px-4 py-8"
      >
        <Icon icon={ImageIcon} size={28} color="mutedForeground" />
        <Text size="sm" weight="medium">
          {emptyLabel}
        </Text>
      </Pressable>
    );
  }
  const details = (
    <>
      <View className="min-w-0 flex-1">
        <Text size="sm" weight="medium" numberOfLines={1}>
          {selectedLabel}
        </Text>
        <Text size="xs" color="mutedForeground">
          {detail}
        </Text>
      </View>
      <Button variant="outline" size="sm" label="Replace" disabled={disabled} onPress={onPick} />
    </>
  );
  // The wide header logo gets the full width above its label; the square logo sits beside it.
  return kind === 'logo' ? (
    <View className="border-border bg-background flex-row items-center gap-3 rounded-lg border p-3">
      <SchoolLogo uri={uri} size={64} />
      {details}
    </View>
  ) : (
    <View className="border-border bg-background gap-3 rounded-lg border p-3">
      <View className="bg-muted/30 items-center rounded-md p-2">
        <FallbackImage
          uri={uri}
          accessibilityIgnoresInvertColors
          resizeMode="contain"
          style={{ width: '100%', height: 56 }}
          fallback={<ImageFallback />}
        />
      </View>
      <View className="flex-row items-center gap-3">{details}</View>
    </View>
  );
}
