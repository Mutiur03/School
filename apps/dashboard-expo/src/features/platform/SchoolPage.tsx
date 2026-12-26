/**
 * One school, and New school (mockup "Super admin panel redesign 2"). Header: logo, name, plan,
 * web address and EIIN, Download students and a More menu (open the website, new passwords for
 * all students). Sections: a menu on laptops (Profile: identity, contact, web address, branding,
 * academic, about; Running: classes, exam types, admins, billing, SMS), tabs on tablets, and on
 * phones a list of sections with a line about each that opens the section. Every section saves
 * from the same pinned bar; profile edits are one form across the six sections. New school shows
 * the profile steps numbered, with a mark on steps with mistakes.
 */
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { usePagePad } from '@/components/layout/PageWidth';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Download, ExternalLink, Globe, KeyRound } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { PlatformSchool } from '@/lib/api';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { cn } from '@/lib/utils';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { usePlatformApi } from '@/session/ApiProvider';
import { useStepBack } from '@/hooks/useStepBack';
import { Card, Cap, DOT, Dot, Logo, Pill } from './kit';
import {
  CREATE_TABS,
  planInfo,
  safeFileName,
  smsBroken,
  smsMode,
  type EditorTab,
  type SelectedSchool,
} from './model';
import { PlatformPage, SaveBar } from './look';
import type { SaveBarState } from './save-bar';
import { SchoolEditor } from './SchoolEditor';
import { useConfirmGate, usePlatformSchools, useSmsOverview } from './ui';

const LABEL: Record<EditorTab, string> = {
  identity: 'Identity',
  contact: 'Contact',
  domains: 'Web address',
  branding: 'Branding',
  academic: 'Academic',
  about: 'About',
  admins: 'Admins',
  billing: 'Billing',
  sms: 'SMS',
};
const PROFILE: EditorTab[] = ['identity', 'contact', 'domains', 'branding', 'academic', 'about'];
const RUNNING: EditorTab[] = ['admins', 'billing', 'sms'];
/** Under Running too, but they open their own page with this school picked. */
const PAGES = [
  { id: 'classes', label: 'Classes', about: 'And their sections', path: '/platform/classes' },
  {
    id: 'exam-types',
    label: 'Exam types',
    about: 'What it can create',
    path: '/platform/exam-types',
  },
] as const;

export const webAddress = (s: Pick<PlatformSchool, 'customDomain' | 'subdomain'>) =>
  s.customDomain || (s.subdomain ? `${s.subdomain} (subdomain)` : 'No web address');

export function SchoolPage({
  selected,
  tab,
  tabChosen,
  fill,
}: {
  selected: Exclude<SelectedSchool, null>;
  tab: EditorTab;
  /** False when the URL names no section: phones then show the list of sections. */
  tabChosen: boolean;
  /** Billing: open with a paid year or a longer trial filled in. */
  fill?: string;
}) {
  const router = useRouter();
  const platform = usePlatformApi();
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const pad = usePagePad();
  const q = usePlatformSchools();
  const smsQ = useSmsOverview();
  const confirm = useConfirmGate();
  const exportFlight = useSingleFlight();
  const [exporting, setExporting] = useState(false);
  const [bar, setBar] = useState<SaveBarState | null>(null);
  const [errorTabs, setErrorTabs] = useState<ReadonlySet<EditorTab>>(new Set());
  const dirty = useRef(false);
  const [profileDirty, setProfileDirty] = useState(false);
  const onDirtyChange = useCallback((d: boolean) => {
    dirty.current = d;
    setProfileDirty(d);
  }, []);
  // Billing and SMS keep their edits only while open; profile edits live across the sections.
  const panelDirty = !!bar && !bar.creating && (tab === 'billing' || tab === 'sms');
  useLeaveGuard(profileDirty || panelDirty, {
    title: 'Leave without saving?',
    message: 'Your changes to this school have not been saved.',
  });
  const creating = selected === 'new';
  const school =
    typeof selected === 'number' ? (q.data?.find((s) => s.id === selected) ?? null) : null;
  const missing = typeof selected === 'number' && !q.isPending && !school;
  const sections = creating ? PROFILE : [...PROFILE, ...RUNNING];
  const current = creating && !CREATE_TABS.has(tab) ? 'identity' : tab;
  const plan = school ? planInfo(school.subscription) : null;
  const billingNeeds = plan ? plan.kind === 'due' || plan.kind === 'locked' : false;
  const smsRow = smsQ.data?.schools.find((r) => r.school_id === school?.id);
  const smsBad = !!smsRow && smsBroken(smsRow);
  const markOf = (t: EditorTab) =>
    t === 'sms' && smsBad ? DOT.red : t === 'billing' && billingNeeds ? DOT.amber : undefined;
  const showList = phone && !creating && !tabChosen;

  const go = useCallback(
    (next: SelectedSchool, nextTab: EditorTab | '') =>
      router.setParams({
        school: next === null ? '' : String(next),
        tab: nextTab,
        fill: '',
      }),
    [router],
  );
  const ask = (unsaved: boolean, to: () => void) => {
    if (!unsaved) {
      to();
      return;
    }
    confirm.ask(
      {
        title: 'Discard unsaved changes?',
        message: 'You have unsaved changes to this school. Leave without saving?',
        confirmLabel: 'Discard',
        tone: 'destructive',
      },
      async () => {
        dirty.current = false;
        to();
      },
    );
  };
  const leave = (to: () => void) => ask(dirty.current || panelDirty, to);
  /** Another section: only billing and SMS edits would be lost. */
  const openTab = (t: EditorTab | '') => {
    if (t !== current) ask(panelDirty, () => go(selected, t));
  };
  const openPage = (path: (typeof PAGES)[number]['path']) =>
    leave(() =>
      router.push({ pathname: path, params: { school: String(selected), from: String(selected) } }),
    );
  const back = () => (phone && !creating && tabChosen ? openTab('') : leave(() => go(null, '')));
  useStepBack(back);

  const exportStudents = () => {
    if (!school) return;
    void exportFlight.run(async () => {
      setExporting(true);
      try {
        const bytes = await platform.exportStudents(school.id);
        await saveFile(bytes, `${safeFileName(school.name)}_students.xlsx`, XLSX_MIME);
        toast.success('Students downloaded');
      } catch (e) {
        toast.error(mutationErrorMessage(e, "Couldn't download students"));
      } finally {
        setExporting(false);
      }
    });
  };
  const newPasswords = () => {
    if (!school) return;
    confirm.ask(
      {
        title: 'New passwords for all students?',
        message: `Every student of ${school.name} gets a new password at once, and the old ones stop working. The new passwords download as an Excel file for the school to hand out. This can't be undone.`,
        confirmLabel: 'Make new passwords',
        tone: 'destructive',
      },
      async () => {
        try {
          const bytes = await platform.rotateStudentPasswords(school.id);
          await saveFile(bytes, `${safeFileName(school.name)}_new_passwords.xlsx`, XLSX_MIME);
          toast.success('New passwords made. The Excel file downloaded.');
        } catch (e) {
          toast.error(mutationErrorMessage(e, "Couldn't make new passwords"));
        }
      },
    );
  };
  const site = school?.customDomain || null;
  const menu = school ? (
    <RowMenu
      testID="school-more"
      title={school.name}
      buttonClassName="h-10 w-10 items-center justify-center rounded-[10px] border border-slate-300 bg-white hover:bg-slate-50"
      items={[
        {
          icon: Download,
          label: 'Download students (Excel)',
          onPress: exportStudents,
          disabled: exporting,
        },
        ...(site
          ? [
              {
                icon: ExternalLink,
                label: "Open the school's website",
                onPress: () => void Linking.openURL(`https://${site}`),
              },
            ]
          : []),
        {
          icon: KeyRound,
          label: 'New passwords for all students',
          onPress: newPasswords,
          destructive: true,
        },
      ]}
    />
  ) : null;

  const step = PROFILE.indexOf(current);
  const nextStep = PROFILE[step + 1];
  const footer = bar ? (
    bar.creating ? (
      <SaveBar
        testID="school-save-bar"
        unsaved={false}
        text={`Step ${step + 1} of ${PROFILE.length}.${phone ? '' : ' You can change all of it later.'}`}
      >
        <Button
          variant="outline"
          label="Cancel"
          disabled={bar.busy}
          onPress={() => leave(() => go(null, ''))}
        />
        {nextStep ? (
          <Button
            testID="school-next"
            label={`Next: ${LABEL[nextStep]}`}
            disabled={bar.busy}
            onPress={() => go(selected, nextStep)}
          />
        ) : (
          <Button testID="school-save" label={bar.label} disabled={bar.busy} onPress={bar.submit} />
        )}
      </SaveBar>
    ) : (
      <SaveBar
        testID="school-save-bar"
        text={
          bar.changes
            ? `${bar.changes} unsaved ${bar.changes === 1 ? 'change' : 'changes'}`
            : 'Unsaved changes'
        }
      >
        <Button variant="outline" label="Discard" disabled={bar.busy} onPress={bar.discard} />
        <Button testID="school-save" label={bar.label} disabled={bar.busy} onPress={bar.submit} />
      </SaveBar>
    )
  ) : undefined;

  const editor =
    creating || school ? (
      <SchoolEditor
        key={String(selected)}
        school={creating ? null : school}
        tab={current}
        onTab={openTab}
        confirm={confirm}
        onCreated={(id) => {
          dirty.current = false;
          go(id, 'billing');
        }}
        onDirtyChange={onDirtyChange}
        onBar={setBar}
        onErrorTabs={setErrorTabs}
        fill={fill}
      />
    ) : null;

  // Phones, inside a section: the bar already names the section and the school.
  const header =
    school && !(phone && tabChosen) ? (
      <View className="min-h-14 flex-row items-center gap-4">
        <Logo logo={school.logo} name={school.name} size={phone ? 48 : 56} />
        <View className="min-w-0 flex-1">
          <View className={cn('gap-x-3 gap-y-1', !phone && 'flex-row flex-wrap items-center')}>
            <Text
              weight="semibold"
              className={cn(phone ? 'text-[18px] leading-6' : 'text-[22px] leading-[30px]')}
            >
              {school.name}
            </Text>
            {plan ? <Pill label={plan.label} tone={plan.tone} /> : null}
          </View>
          {!phone ? (
            <View className="flex-row items-center gap-2">
              <Icon icon={Globe} size={14} rawColor="#64748b" />
              <Text numberOfLines={1} className="shrink text-[14px] leading-5 text-slate-500">
                {webAddress(school)}
                {school.eiin ? `  ·  EIIN ${school.eiin}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
        {!phone ? (
          <View className="flex-row gap-2">
            <Button
              variant="outline"
              icon={Download}
              label={exporting ? 'Downloading…' : 'Download students'}
              disabled={exporting}
              onPress={exportStudents}
            />
            {menu}
          </View>
        ) : (
          menu
        )}
      </View>
    ) : null;

  const stepNav = (
    <View accessibilityRole="tablist" style={{ width: 200 }} testID="school-sections">
      {creating ? (
        sections.map((t, i) => (
          <NavItem
            key={t}
            tab={t}
            active={t === current}
            onPress={() => openTab(t)}
            lead={
              <View
                className={cn(
                  'h-[22px] w-[22px] items-center justify-center rounded-full',
                  errorTabs.has(t) ? 'bg-red-50' : t === current ? 'bg-slate-900' : 'bg-slate-200',
                )}
              >
                <Text
                  weight="bold"
                  className={cn(
                    'text-[12px]',
                    errorTabs.has(t)
                      ? 'text-red-700'
                      : t === current
                        ? 'text-white'
                        : 'text-slate-600',
                  )}
                >
                  {errorTabs.has(t) ? '!' : String(i + 1)}
                </Text>
              </View>
            }
          />
        ))
      ) : (
        <>
          <Cap className="mb-1.5 px-3">Profile</Cap>
          {PROFILE.map((t) => (
            <NavItem
              key={t}
              tab={t}
              active={t === current}
              error={errorTabs.has(t)}
              onPress={() => openTab(t)}
            />
          ))}
          <Cap className="mb-2 mt-5 px-3">Running</Cap>
          {PAGES.map((p) => (
            <NavItem key={p.id} tab={p.id} label={p.label} onPress={() => openPage(p.path)} />
          ))}
          {RUNNING.map((t) => (
            <NavItem
              key={t}
              tab={t}
              active={t === current}
              mark={markOf(t)}
              onPress={() => openTab(t)}
            />
          ))}
        </>
      )}
    </View>
  );

  const tabs = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="border-b border-slate-200"
      style={{ marginHorizontal: -pad }}
      contentContainerStyle={{ paddingHorizontal: pad }}
      testID="school-sections"
    >
      {sections.map((t, i) => {
        const on = t === current;
        return (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`school-tab-${t}`}
            onPress={() => openTab(t)}
            className={cn(
              'h-11 flex-row items-center gap-1.5 px-3',
              on && 'border-b-2 border-slate-900',
            )}
          >
            <Text
              weight={on ? 'semibold' : 'medium'}
              className={cn(
                'text-[14px]',
                on ? 'text-slate-900' : 'text-slate-500',
                errorTabs.has(t) && 'text-red-700',
              )}
            >
              {creating ? `${i + 1}. ${LABEL[t]}` : LABEL[t]}
            </Text>
            {markOf(t) ? <Dot color={markOf(t)!} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const summary: Record<EditorTab, string> = school
    ? {
        identity:
          [school.shortName, school.eiin ? `EIIN ${school.eiin}` : null]
            .filter(Boolean)
            .join(' · ') || 'Not filled in',
        contact: [school.phone, school.district].filter(Boolean).join(' · ') || 'Not filled in',
        domains: webAddress(school),
        branding: school.bannerUrls.length
          ? `Logo, ${school.bannerUrls.length} ${school.bannerUrls.length === 1 ? 'banner' : 'banners'}`
          : 'Logo, no banners',
        academic: [school.medium, school.gender].filter(Boolean).join(' · ') || 'Not filled in',
        about: school.descriptions.main ? 'Written' : 'Not written',
        admins: 'Who can sign in',
        billing: plan?.label ?? '',
        sms: smsBad
          ? "Isn't working"
          : smsRow
            ? { 'not-configured': 'Not set up', shared: 'Shared', 'self-hosted': 'Own account' }[
                smsMode(smsRow)
              ] +
              (smsRow.estimated_sms != null
                ? ` · ${smsRow.estimated_sms.toLocaleString()} texts`
                : '')
            : 'Texts to parents',
      }
    : ({} as Record<EditorTab, string>);

  const sectionList = (
    <View className="gap-2" testID="school-sections">
      {[
        ['Running', ['sms', 'billing', 'admins']],
        ['Profile', PROFILE],
      ].map(([group, list]) => (
        <View key={group as string} className="gap-2">
          <Cap className="px-1 pt-2">{group as string}</Cap>
          <Card flush>
            {(list as EditorTab[]).map((t, i) => (
              <Pressable
                key={t}
                accessibilityRole="link"
                testID={`school-tab-${t}`}
                onPress={() => openTab(t)}
                className={cn(
                  'h-[52px] flex-row items-center gap-3 px-4',
                  i > 0 && 'border-t border-slate-100',
                )}
              >
                <Text weight="semibold" style={{ width: 104 }} className="text-[15px]">
                  {LABEL[t]}
                </Text>
                <Text
                  numberOfLines={1}
                  className={cn(
                    'min-w-0 flex-1 text-[14px]',
                    t === 'sms' && smsBad ? 'text-red-700' : 'text-slate-500',
                  )}
                >
                  {summary[t]}
                </Text>
                {markOf(t) ? <Dot color={markOf(t)!} /> : null}
                <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
              </Pressable>
            ))}
            {group === 'Running'
              ? PAGES.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="link"
                    testID={`school-tab-${p.id}`}
                    onPress={() => openPage(p.path)}
                    className="h-[52px] flex-row items-center gap-3 border-t border-slate-100 px-4"
                  >
                    <Text weight="semibold" className="w-[104px] text-[15px]">
                      {p.label}
                    </Text>
                    <Text className="min-w-0 flex-1 text-[14px] text-slate-500">{p.about}</Text>
                    <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
                  </Pressable>
                ))
              : null}
          </Card>
        </View>
      ))}
    </View>
  );

  const inSection = phone && !creating && tabChosen;
  return (
    <PlatformPage
      title={creating ? 'New school' : inSection || !phone ? LABEL[current] : 'School'}
      crumb={{
        parent: 'Schools',
        name: creating ? 'New' : (school?.name ?? 'School'),
        onPress: () => leave(() => go(null, '')),
      }}
      back={{ label: 'Back', onPress: back }}
      sub={
        creating ? `Step ${step + 1} of ${PROFILE.length}` : inSection ? school?.name : undefined
      }
      scrollKey={showList ? 'sections' : current}
      onRefresh={bar ? undefined : () => void q.refetch()}
      refreshing={q.isRefetching}
      footer={footer}
      dockFooter
    >
      {header}
      {missing ? (
        <Card title="School not found">
          <Text className="text-[14px] text-slate-500">
            This school no longer exists or you can&apos;t open it.
          </Text>
        </Card>
      ) : showList ? (
        sectionList
      ) : laptop ? (
        <View className="flex-row items-start gap-6">
          {stepNav}
          <View className="min-w-0 flex-1">{editor}</View>
        </View>
      ) : (
        <View className="gap-6">
          {phone && !creating ? null : tabs}
          {editor}
        </View>
      )}
      {confirm.dialog}
    </PlatformPage>
  );
}

function NavItem({
  tab,
  label,
  active = false,
  onPress,
  lead,
  mark,
  error,
}: {
  tab: string;
  /** For a link that is not a section. */
  label?: string;
  active?: boolean;
  onPress: () => void;
  lead?: ReactNode;
  /** Dot colour. */
  mark?: string;
  error?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      testID={`school-tab-${tab}`}
      onPress={onPress}
      className={cn(
        'h-10 flex-row items-center gap-2.5 rounded-[10px] px-3',
        active ? 'bg-slate-200' : 'hover:bg-slate-100',
      )}
    >
      {lead}
      <Text
        weight={active ? 'semibold' : 'medium'}
        className={cn(
          'flex-1 text-[14px]',
          active ? 'text-slate-900' : 'text-slate-600',
          error && 'text-red-700',
        )}
      >
        {label ?? LABEL[tab as EditorTab]}
      </Text>
      {mark ? <Dot color={mark} /> : null}
      {error ? <Dot color={DOT.red} /> : null}
    </Pressable>
  );
}
