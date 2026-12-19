/**
 * One school, and New school (mockup "Super admin panel redesign": one school, new school).
 * Header: back link, logo, name, plan, web address and EIIN, Download students and a More menu
 * (open the website, new passwords for all students). Sections: a menu on laptops (Profile:
 * identity, contact, web address, branding, academic, about; Running: admins, billing, SMS),
 * tabs on tablets, and on phones a list of sections with a line about each that opens the
 * section. New school shows the six profile steps numbered, with a mark on steps with mistakes.
 * Profile edits are one form across the six sections, saved from the pinned bar.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { usePagePad } from '@/components/layout/PageWidth';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
} from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { PlatformSchool } from '@/lib/api';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';
import { Card, Cap, DOT, Dot, Logo, Pill } from './kit';
import {
  CREATE_TABS,
  planInfo,
  safeFileName,
  smsMode,
  type EditorTab,
  type SelectedSchool,
} from './model';
import { SchoolEditor, type SaveBarState } from './SchoolEditor';
import { useConfirmGate, usePlatformKey, usePlatformSchools } from './ui';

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

export const webAddress = (s: Pick<PlatformSchool, 'customDomain' | 'subdomain'>) =>
  s.customDomain || (s.subdomain ? `${s.subdomain} (subdomain)` : 'No web address');

export function SchoolPage({
  selected,
  tab,
  tabChosen,
}: {
  selected: Exclude<SelectedSchool, null>;
  tab: EditorTab;
  /** False when the URL names no section: phones then show the list of sections. */
  tabChosen: boolean;
}) {
  const router = useRouter();
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const pad = usePagePad();
  const q = usePlatformSchools();
  const smsQ = useQuery({
    queryKey: key('sms-overview'),
    queryFn: ({ signal }) => platform.smsOverview(signal),
    staleTime: 30_000,
    enabled: phone,
  });
  const confirm = useConfirmGate();
  const exportFlight = useSingleFlight();
  const [exporting, setExporting] = useState(false);
  const [bar, setBar] = useState<SaveBarState | null>(null);
  const [errorTabs, setErrorTabs] = useState<ReadonlySet<EditorTab>>(new Set());
  const dirty = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  const creating = selected === 'new';
  const school =
    typeof selected === 'number' ? (q.data?.find((s) => s.id === selected) ?? null) : null;
  const missing = typeof selected === 'number' && !q.isPending && !school;
  const sections = creating ? PROFILE : [...PROFILE, ...RUNNING];
  const current = creating && !CREATE_TABS.has(tab) ? 'identity' : tab;
  const plan = school ? planInfo(school.subscription) : null;
  const billingNeeds = plan ? plan.kind === 'due' || plan.kind === 'locked' : false;
  const showList = phone && !creating && !tabChosen;

  const go = useCallback(
    (next: SelectedSchool, nextTab: EditorTab | '') =>
      router.setParams({ school: next === null ? '' : String(next), tab: nextTab }),
    [router],
  );
  const leave = (to: () => void) => {
    if (!dirty.current) {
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
  const back = () =>
    phone && !creating && tabChosen ? go(selected, '') : leave(() => go(null, ''));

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

  const footer = bar ? (
    <View
      testID="school-save-bar"
      className="h-[72px] flex-row items-center gap-3 border-t border-slate-200 bg-white"
      style={{ paddingHorizontal: pad }}
    >
      {bar.creating ? (
        <Text numberOfLines={2} className="min-w-0 flex-1 text-[14px] leading-5 text-slate-500">
          {phone ? 'Fill in each step.' : 'Fill in each step, then create the school.'}
        </Text>
      ) : (
        <>
          <Dot color={DOT.amber} />
          <Text weight="semibold" numberOfLines={1} className="min-w-0 flex-1 text-[14px]">
            {bar.changes
              ? `${bar.changes} unsaved ${bar.changes === 1 ? 'change' : 'changes'}`
              : 'Unsaved changes'}
          </Text>
        </>
      )}
      <Button
        variant="outline"
        label={bar.creating ? 'Cancel' : 'Discard'}
        disabled={bar.busy}
        onPress={bar.creating ? () => leave(() => go(null, '')) : bar.discard}
      />
      <Button testID="school-save" label={bar.label} disabled={bar.busy} onPress={bar.submit} />
    </View>
  ) : undefined;

  const editor =
    creating || school ? (
      <SchoolEditor
        key={String(selected)}
        school={creating ? null : school}
        tab={current}
        onTab={(t) => go(selected, t)}
        confirm={confirm}
        onCreated={(id) => {
          dirty.current = false;
          go(id, 'billing');
        }}
        onDirtyChange={onDirtyChange}
        onBar={setBar}
        onErrorTabs={setErrorTabs}
      />
    ) : null;

  const header = (
    <View>
      <Pressable
        accessibilityRole="link"
        onPress={back}
        testID="school-back"
        className="mb-3 h-5 flex-row items-center gap-1 self-start"
      >
        <Icon icon={ChevronLeft} size={16} rawColor="#475569" />
        <Text className="text-[14px] text-slate-600">
          {phone && !creating && tabChosen ? (school?.name ?? 'School') : 'All schools'}
        </Text>
      </Pressable>
      {creating ? (
        <View className="min-h-14 justify-center">
          <Text weight="bold" accessibilityRole="header" className="text-[24px] leading-8">
            New school
          </Text>
          <Text className="text-[14px] leading-5 text-slate-500">
            Fill in the steps, then create. You can change all of it later.
          </Text>
        </View>
      ) : school && !(phone && tabChosen) ? (
        <View className="min-h-14 flex-row items-center gap-4">
          <Logo logo={school.logo} name={school.name} size={phone ? 48 : 56} />
          <View className="min-w-0 flex-1">
            <View className={cn('gap-x-3 gap-y-1', phone ? '' : 'flex-row items-center')}>
              <Text
                weight="bold"
                accessibilityRole="header"
                numberOfLines={phone ? 2 : 1}
                className={cn('shrink', phone ? 'text-[19px] leading-6' : 'text-[24px] leading-8')}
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
      ) : null}
    </View>
  );

  const stepNav = (
    <View accessibilityRole="tablist" style={{ width: 216 }} testID="school-sections">
      {creating ? (
        sections.map((t, i) => (
          <NavItem
            key={t}
            tab={t}
            active={t === current}
            onPress={() => go(selected, t)}
            lead={
              <View
                className={cn(
                  'h-[22px] w-[22px] items-center justify-center rounded-full',
                  errorTabs.has(t) ? 'bg-red-50' : 'bg-slate-100',
                )}
              >
                <Text
                  weight="bold"
                  className={cn(
                    'text-[12px]',
                    errorTabs.has(t) ? 'text-red-700' : 'text-slate-600',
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
          <Cap className="mb-2 px-3">Profile</Cap>
          {PROFILE.map((t) => (
            <NavItem
              key={t}
              tab={t}
              active={t === current}
              error={errorTabs.has(t)}
              onPress={() => go(selected, t)}
            />
          ))}
          <Cap className="mb-2 mt-5 px-3">Running</Cap>
          {RUNNING.map((t) => (
            <NavItem
              key={t}
              tab={t}
              active={t === current}
              mark={t === 'billing' && billingNeeds}
              onPress={() => go(selected, t)}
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
            onPress={() => go(selected, t)}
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
            {t === 'billing' && billingNeeds ? <Dot color={DOT.amber} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const smsRow = smsQ.data?.schools.find((r) => r.school_id === school?.id);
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
        sms: smsRow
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
        ['Profile', PROFILE],
        ['Running', RUNNING],
      ].map(([group, list]) => (
        <View key={group as string} className="gap-2">
          <Cap className="px-1 pt-2">{group as string}</Cap>
          <Card flush>
            {(list as EditorTab[]).map((t, i) => (
              <Pressable
                key={t}
                accessibilityRole="link"
                testID={`school-tab-${t}`}
                onPress={() => go(selected, t)}
                className={cn(
                  'h-[52px] flex-row items-center gap-3 px-4',
                  i > 0 && 'border-t border-slate-100',
                )}
              >
                <Text weight="semibold" style={{ width: 104 }} className="text-[15px]">
                  {LABEL[t]}
                </Text>
                <Text numberOfLines={1} className="min-w-0 flex-1 text-[14px] text-slate-500">
                  {summary[t]}
                </Text>
                {t === 'billing' && billingNeeds ? <Dot color={DOT.amber} /> : null}
                <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );

  return (
    <PageLayout
      title={creating ? 'New school' : (school?.name ?? 'School')}
      hideHeader
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={footer}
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
        <View className="flex-row items-start gap-8">
          {stepNav}
          <View className="min-w-0 flex-1">{editor}</View>
        </View>
      ) : (
        <View className="gap-6">
          {phone && !creating ? (
            <Text weight="bold" accessibilityRole="header" className="text-[20px] leading-7">
              {LABEL[current]}
            </Text>
          ) : (
            tabs
          )}
          {editor}
        </View>
      )}
      {confirm.dialog}
    </PageLayout>
  );
}

function NavItem({
  tab,
  active,
  onPress,
  lead,
  mark,
  error,
}: {
  tab: EditorTab;
  active: boolean;
  onPress: () => void;
  lead?: ReactNode;
  mark?: boolean;
  error?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      testID={`school-tab-${tab}`}
      onPress={onPress}
      className={cn(
        'h-10 flex-row items-center gap-2.5 rounded-[10px] border px-3',
        active ? 'border-slate-200 bg-white' : 'border-transparent hover:bg-slate-100',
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
        {LABEL[tab]}
      </Text>
      {mark ? <Dot color={DOT.amber} /> : null}
      {error ? <Dot color={DOT.red} /> : null}
    </Pressable>
  );
}
