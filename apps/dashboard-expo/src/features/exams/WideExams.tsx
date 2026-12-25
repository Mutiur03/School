/**
 * Exams on tablets and laptops (mockup rows "Laptop" and "Tablet"): title with the session
 * switch and "Add exam", the year-end gap note, the year at a glance (one bar per exam), status
 * chips with a class menu, then the exams table. Laptops 1300px and wider show the picked exam
 * in a panel on the right; narrower screens open it in a dialog. The form, copy last year and
 * result PDFs are dialogs.
 */
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { useScrollMemory } from '@/navigation/page-memory';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { Icon } from '@/components/ui/Icon';
import { AlertTriangle, Check, ChevronDown, Copy, Plus, XIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { LoadingRows, StateMessage } from '@/features/marks/parts';
import { ExamGenProgress } from '@/features/results/MarksheetGenPanel';
import { Segment } from '@/features/results/parts';
import { PopOption, PopoverCard, usePopover } from '@/features/students/list/Popover';
import { cn } from '@/lib/utils';
import type { ExamRowV, ExamsV } from './ExamsScreen';
import {
  Bar,
  BigButton,
  CenterDialog,
  CopyBody,
  ExamDetail,
  ExamToast,
  FormBody,
  INK,
  MUTED,
  PdfsBody,
  StageLine,
  StagePill,
  YearEndTag,
} from './parts';

export function WideExams({ v }: { v: ExamsV }) {
  const memory = useScrollMemory('list', String(v.year));
  const { width } = useWindowDimensions();
  const panel = width >= 1300;
  const pad = usePagePad();
  const clsPop = usePopover();
  const empty = !v.loading && v.message && !v.message.button;
  const showList = !v.loading && !v.message;
  const close = () => v.setSheet(null);

  return (
    <View className="flex-1 bg-slate-50">
      <PageWidth inset={pad} className="flex-1">
        {/* Title, session and Add */}
        <View
          className="z-10 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[240px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Exams
            </Text>
            <Text className="text-sm leading-5 text-slate-500">{v.sub}</Text>
          </View>
          <View className="flex-row items-center gap-2">
            {v.years.length > 1 ? <YearSwitch v={v} /> : null}
            <BigButton
              primary
              icon={Plus}
              label="Add exam"
              onPress={v.openAdd}
              testID="exams-add"
            />
          </View>
        </View>

        <View className="flex-1 flex-row gap-4 pb-4" style={{ paddingHorizontal: pad }}>
          <View className="min-w-0 flex-1">
            {v.loading ? (
              <View className="flex-1 rounded-[14px] border border-slate-200 bg-white">
                <LoadingRows wide />
              </View>
            ) : v.message ? (
              <View className="flex-1 rounded-[14px] border border-slate-200 bg-white">
                <StateMessage msg={v.message} testID="exams-message" />
                {empty ? (
                  <View className="flex-row justify-center gap-2 pb-10">
                    {v.canCopy ? (
                      <BigButton
                        primary
                        icon={Copy}
                        label={`Copy ${v.prevYear} exams`}
                        onPress={v.openCopy}
                        testID="exams-copy-open"
                      />
                    ) : null}
                    <BigButton
                      primary={!v.canCopy}
                      icon={Plus}
                      label="Add an exam"
                      onPress={v.openAdd}
                    />
                  </View>
                ) : null}
              </View>
            ) : showList ? (
              <ScrollView {...memory} className="flex-1" contentContainerClassName="gap-3 pb-6">
                {v.gapText ? (
                  <View className="flex-row gap-2.5 rounded-[12px] border border-[#fee685] bg-[#fffbeb] px-3.5 py-2.5">
                    <Icon icon={AlertTriangle} size={18} rawColor="#bb4d00" />
                    <Text className="flex-1 text-sm leading-5 text-[#7b3306]">{v.gapText}</Text>
                  </View>
                ) : null}

                {/* Chips and class menu */}
                <View className="z-10 flex-row flex-wrap items-center gap-2">
                  <View accessibilityRole="tablist" className="flex-1 flex-row flex-wrap gap-1.5">
                    {v.chips.map((c) => (
                      <Pressable
                        key={c.key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: c.on }}
                        onPress={c.press}
                        className={cn(
                          'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3',
                          c.on
                            ? 'border-slate-900 bg-slate-900'
                            : 'border-slate-300 bg-white hover:bg-slate-50',
                        )}
                      >
                        <Text
                          weight="semibold"
                          className={cn('text-[13px]', c.on ? 'text-white' : 'text-slate-900')}
                        >
                          {c.label}
                        </Text>
                        <Text
                          tabular
                          className={cn('text-[13px]', c.on ? 'text-slate-300' : 'text-slate-500')}
                        >
                          {c.count}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    ref={clsPop.ref}
                    testID="exams-class"
                    accessibilityRole="button"
                    accessibilityLabel={`Show exams for: ${v.clsLabel}. Change`}
                    accessibilityState={{ expanded: clsPop.isOpen }}
                    onPress={clsPop.toggle}
                    className="min-h-9 flex-row items-center gap-1 rounded-full border border-slate-300 bg-white pl-3 pr-2 hover:bg-slate-50"
                  >
                    <Text className="text-[13px] text-slate-500">Class</Text>
                    <Text weight="semibold" className="text-[13px]">
                      {v.clsLabel}
                    </Text>
                    <Icon icon={ChevronDown} size={14} rawColor={MUTED} />
                  </Pressable>
                </View>

                {v.noMatch ? (
                  <View className="items-center gap-2 rounded-[14px] border border-slate-200 bg-white px-6 py-12">
                    <Text weight="semibold" className="text-center text-base">
                      {v.noMatch}
                    </Text>
                    <Text className="text-center text-sm text-slate-500">
                      Try another class or show all exams.
                    </Text>
                    <BigButton label="Show all exams" onPress={v.clear} className="mt-1" />
                  </View>
                ) : (
                  <ExamTable v={v} panel={panel} narrow={width < 1024} />
                )}
              </ScrollView>
            ) : null}

            {v.toast ? (
              <View pointerEvents="none" className="absolute inset-x-0 bottom-3 items-center">
                <View className="w-[460px] max-w-full">
                  <ExamToast toast={v.toast} />
                </View>
              </View>
            ) : null}
          </View>

          {panel && showList && v.detail ? (
            <View
              testID="exams-panel"
              accessibilityLabel={`${v.detail.title} details`}
              className="w-[390px] overflow-hidden rounded-[14px] border border-slate-200 bg-white"
            >
              <View className="gap-1.5 border-b border-slate-100 px-4 pb-3 pt-4">
                <View className="flex-row items-start gap-2">
                  <Text
                    weight="bold"
                    accessibilityRole="header"
                    className="flex-1 text-xl leading-[26px]"
                  >
                    {v.detail.title}
                  </Text>
                  <Pressable
                    testID="exams-panel-close"
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    onPress={v.closeExam}
                    className="h-9 w-9 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
                  >
                    <Icon icon={XIcon} size={18} rawColor={MUTED} />
                  </Pressable>
                </View>
                <StageLine st={v.detail.st} ye={v.detail.e.is_year_end} />
              </View>
              <ScrollView className="flex-1">
                <ExamDetail d={v.detail} />
              </ScrollView>
            </View>
          ) : null}
        </View>
      </PageWidth>

      <PopoverCard
        pop={clsPop}
        width={260}
        align="right"
        label="Show exams for"
        testID="exams-class-menu"
      >
        {v.clsRows.map((c) => (
          <PopOption
            key={c.cls ?? 'all'}
            label={c.label}
            hint={c.cls === null ? undefined : c.note.replace(/ in \d{4}$/, '')}
            on={c.on}
            onPress={() => {
              clsPop.close();
              c.press();
            }}
          />
        ))}
      </PopoverCard>

      {/* The exam, on tablets */}
      <CenterDialog
        open={!panel && v.sheet === 'exam' && !!v.detail}
        onClose={close}
        width={560}
        title={v.detail?.title ?? ''}
        head={v.detail ? <StageLine st={v.detail.st} ye={v.detail.e.is_year_end} /> : null}
        testID="exams-detail"
      >
        {v.detail ? <ExamDetail d={v.detail} /> : null}
      </CenterDialog>

      <CenterDialog
        open={v.sheet === 'pdfs' && !!v.detail}
        onClose={() => v.setSheet(panel ? null : 'exam')}
        width={560}
        title="Result PDFs"
        head={v.detail ? <Text className="text-sm text-slate-500">{v.detail.title}</Text> : null}
        footer={
          <BigButton primary label="Done" onPress={() => v.setSheet(panel ? null : 'exam')} />
        }
        testID="exams-pdfs"
      >
        {v.detail ? <PdfsBody rows={v.detail.pdfRows} /> : null}
      </CenterDialog>

      <CenterDialog
        open={v.sheet === 'copy'}
        onClose={v.copy.cancel}
        width={520}
        title={v.copy.title}
        footer={
          <>
            <BigButton label="Cancel" onPress={v.copy.cancel} />
            <BigButton
              primary
              label={v.copy.busy ? 'Copying…' : v.copy.button}
              disabled={!v.copy.canGo || v.copy.busy}
              onPress={v.copy.go}
              testID="exams-copy-go"
            />
          </>
        }
        testID="exams-copy"
      >
        <CopyBody c={v.copy} />
      </CenterDialog>

      <CenterDialog
        open={v.sheet === 'form' && !!v.form}
        onClose={() => v.form?.cancel()}
        width={600}
        title={v.form?.title ?? ''}
        footer={
          v.form ? (
            <>
              <BigButton label="Cancel" onPress={v.form.cancel} />
              <BigButton
                primary
                label={v.form.saving ? 'Saving…' : v.form.save}
                disabled={v.form.saving}
                onPress={v.form.submit}
                testID="exams-form-save"
              />
            </>
          ) : null
        }
        testID="exams-form"
      >
        {v.form ? <FormBody f={v.form} wide /> : null}
      </CenterDialog>
    </View>
  );
}

/** Session years: each shown in full; past four years it becomes a menu. */
function YearSwitch({ v }: { v: ExamsV }) {
  const pop = usePopover();
  if (v.years.length <= 4) {
    return (
      <Segment
        fit
        label="Session"
        items={v.years.map((y) => ({ key: String(y), label: String(y) }))}
        value={String(v.year)}
        onChange={(k) => v.setYear(Number(k))}
        height={36}
        className="bg-[#e2e8f0]"
      />
    );
  }
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID="exams-year"
        accessibilityRole="button"
        accessibilityLabel={`Session: ${v.year}. Change`}
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className="min-h-[42px] flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white pl-3.5 pr-2.5 hover:bg-slate-50"
      >
        <Text className="text-sm text-slate-500">Session</Text>
        <Text weight="semibold" tabular className="text-sm">
          {v.year}
        </Text>
        <Icon icon={ChevronDown} size={16} rawColor={MUTED} />
      </Pressable>
      <PopoverCard pop={pop} width={180} align="right" label="Session" testID="exams-year-menu">
        {v.years.map((y) => (
          <PopOption
            key={y}
            label={String(y)}
            on={y === v.year}
            onPress={() => {
              pop.close();
              v.setYear(y);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}

function ExamTable({ v, panel, narrow }: { v: ExamsV; panel: boolean; narrow: boolean }) {
  const openId = panel ? v.sel?.e.id : undefined;
  const datesW = narrow ? 130 : 160;
  return (
    <View
      className="overflow-hidden rounded-[14px] border border-slate-200 bg-white"
      accessibilityRole="list"
    >
      <View className="min-h-10 flex-row items-center gap-3 border-b border-slate-200 bg-slate-50 px-4">
        <Head className="flex-1">Exam</Head>
        <Head style={{ width: datesW }}>Dates</Head>
        <Head className="w-[150px]">Status</Head>
        <Head className="w-[120px]">Marks entered</Head>
        {narrow ? null : <Head className="w-[120px]">Files</Head>}
      </View>
      {v.shown.map((r) => (
        <Row key={r.e.id} r={r} on={openId === r.e.id} datesW={datesW} narrow={narrow} />
      ))}
    </View>
  );
}

function Head({
  children,
  className,
  style,
}: {
  children: string;
  className?: string;
  style?: { width: number };
}) {
  return (
    <Text weight="semibold" className={cn('text-xs text-slate-500', className)} style={style}>
      {children}
    </Text>
  );
}

function Row({
  r,
  on,
  datesW,
  narrow,
}: {
  r: ExamRowV;
  on: boolean;
  datesW: number;
  narrow: boolean;
}) {
  return (
    <Pressable
      testID={`exam-row-${r.e.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${r.title}, ${r.st.label}. Open`}
      onPress={r.open}
      className={cn(
        'min-h-[68px] flex-row items-center gap-3 border-b border-slate-100 px-4 py-2.5',
        on ? 'bg-slate-100' : 'hover:bg-slate-50',
      )}
    >
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Text weight="semibold" numberOfLines={1} className="shrink text-[15px] leading-5">
            {r.title}
          </Text>
          {r.e.is_year_end ? <YearEndTag /> : null}
        </View>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {r.classes}
        </Text>
        {r.st.k === 'upcoming' ? null : <ExamGenProgress examId={r.e.id} />}
      </View>
      <Text tabular className="text-sm" style={{ width: datesW }}>
        {r.dates}
      </Text>
      <View className="w-[150px] gap-1">
        <StagePill st={r.st} small />
        <Text numberOfLines={1} className="text-xs text-slate-500">
          {r.st.note}
        </Text>
      </View>
      <View className="w-[120px]">
        <MarksCell r={r} />
      </View>
      {narrow ? null : (
        <View className="w-[120px] gap-0.5">
          <View className="flex-row items-center gap-1">
            <Icon
              icon={r.e.routine ? Check : XIcon}
              size={14}
              rawColor={r.e.routine ? '#047857' : '#94a3b8'}
            />
            <Text className="text-[13px] text-slate-700">
              {r.e.routine ? 'Routine' : 'No routine'}
            </Text>
          </View>
          <Text tabular className="text-[13px] text-slate-500">
            {r.pdfs === 1 ? '1 result PDF' : `${r.pdfs} result PDFs`}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function MarksCell({ r }: { r: ExamRowV }) {
  if (r.st.k === 'upcoming') return <Text className="text-sm text-slate-400">—</Text>;
  if (!r.hasProgress) return <ActivityIndicator size="small" color={MUTED} />;
  const p = r.p;
  const head = p.complete ? 'All in' : p.none ? 'None yet' : `${p.pct}%`;
  return (
    <View className="gap-1">
      <View className="flex-row items-baseline gap-1.5">
        <Text
          weight="semibold"
          tabular
          className="text-sm"
          style={{ color: p.complete ? '#047857' : INK }}
        >
          {head}
        </Text>
        <Text tabular className="text-xs text-slate-500">
          {`${p.done.toLocaleString('en-US')} of ${p.all.toLocaleString('en-US')}`}
        </Text>
      </View>
      <Bar ratio={p.all ? p.done / p.all : 0} fill={p.complete ? '#10b981' : '#f59e0b'} />
    </View>
  );
}
