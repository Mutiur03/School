/**
 * Exams on a phone (mockup row "Phone"): session chips, the year-end gap note, status chips and a
 * class button, then one card per exam. A card opens the exam in a bottom sheet; the form is a
 * full-screen page; result PDFs, copy last year and the class list are bottom sheets.
 */
import { Pressable, RefreshControl, View } from 'react-native';
import { useScrollMemory } from '@/navigation/page-memory';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import { AlertTriangle, Check, ChevronDown, Copy, Plus, XIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { LoadingRows, StateMessage } from '@/features/marks/parts';
import { YearChips } from '@/features/marks/PhoneMarks';
import { ExamGenProgress } from '@/features/results/MarksheetGenPanel';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { cn } from '@/lib/utils';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import type { ExamRowV, ExamsV } from './ExamsScreen';
import {
  AddFab,
  Bar,
  BigButton,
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

export function PhoneExams({ v }: { v: ExamsV }) {
  const memory = useScrollMemory('list', String(v.year));
  const pull = usePullRefresh();
  const insets = useSafeAreaInsets();
  const fab = !v.loading && !v.message;
  const close = () => v.setSheet(null);
  const empty = !v.loading && v.message && !v.message.button;
  return (
    <View className="flex-1 bg-white">
      <View className="gap-2.5 px-3 pb-2 pt-2.5">
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 text-[13px] leading-[18px] text-slate-500">{v.sub}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <YearChips years={v.years} year={v.year} onPick={v.setYear} />
        </ScrollView>
      </View>

      {v.loading ? (
        <LoadingRows />
      ) : v.message ? (
        <View className="flex-1">
          <StateMessage msg={v.message} testID="exams-message" />
          {empty ? (
            <View className="gap-2 px-5 pb-8">
              {v.canCopy ? (
                <BigButton
                  primary
                  icon={Copy}
                  label={`Copy ${v.prevYear} exams`}
                  onPress={v.openCopy}
                  testID="exams-copy-open"
                />
              ) : null}
              <BigButton primary={!v.canCopy} icon={Plus} label="Add an exam" onPress={v.openAdd} />
            </View>
          ) : null}
        </View>
      ) : (
        <ScrollView
          {...memory}
          refreshControl={<RefreshControl {...pull} />}
          className="flex-1"
          contentContainerClassName="pb-24"
        >
          {v.gapText ? (
            <View className="mx-3 mb-2 flex-row gap-2.5 rounded-[12px] border border-[#fee685] bg-[#fffbeb] px-3 py-2.5">
              <Icon icon={AlertTriangle} size={18} rawColor="#bb4d00" />
              <Text className="flex-1 text-[13px] leading-[18px] text-[#7b3306]">{v.gapText}</Text>
            </View>
          ) : null}

          <View className="flex-row items-center gap-2 pb-1 pl-3 pr-3">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1">
              <View accessibilityRole="tablist" className="flex-row gap-1.5">
                {v.chips.map((c) => (
                  <Pressable
                    key={c.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: c.on }}
                    onPress={c.press}
                    className={cn(
                      'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3',
                      c.on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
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
            </ScrollView>
            <Pressable
              testID="exams-class"
              accessibilityRole="button"
              accessibilityLabel={`Show exams for: ${v.clsLabel}. Change`}
              onPress={() => v.setSheet('classes')}
              className="min-h-9 shrink-0 flex-row items-center gap-1 rounded-full border border-slate-300 bg-white pl-3 pr-2"
            >
              <Text weight="semibold" numberOfLines={1} className="max-w-[110px] text-[13px]">
                {v.clsLabel}
              </Text>
              <Icon icon={ChevronDown} size={14} rawColor={MUTED} />
            </Pressable>
          </View>

          {v.noMatch ? (
            <View className="items-center gap-2 px-6 py-10">
              <Text weight="semibold" className="text-center text-base">
                {v.noMatch}
              </Text>
              <Text className="text-center text-sm text-slate-500">
                Try another class or show all exams.
              </Text>
              <BigButton label="Show all exams" onPress={v.clear} className="mt-1" />
            </View>
          ) : (
            <View className="gap-2.5 px-3 pt-2">
              {v.shown.map((r) => (
                <ExamCard key={r.e.id} r={r} />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {fab ? <AddFab onPress={v.openAdd} bottom={insets.bottom + 16} /> : null}

      {v.toast ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-3"
          style={{ bottom: insets.bottom + (fab ? 88 : 12) }}
        >
          <ExamToast toast={v.toast} />
        </View>
      ) : null}

      {/* The exam */}
      <ListSheet
        open={v.sheet === 'exam' && !!v.detail}
        onClose={close}
        header={
          v.detail ? (
            <View className="flex-row items-start gap-2">
              <View className="min-w-0 flex-1 gap-1.5">
                <Text weight="bold" accessibilityRole="header" className="text-xl leading-[26px]">
                  {v.detail.title}
                </Text>
                <StageLine st={v.detail.st} ye={v.detail.e.is_year_end} />
              </View>
              <CloseButton onPress={close} />
            </View>
          ) : undefined
        }
        testID="exams-detail"
      >
        {v.detail ? <ExamDetail d={v.detail} flush /> : null}
      </ListSheet>

      {/* Result PDFs */}
      <ListSheet
        open={v.sheet === 'pdfs' && !!v.detail}
        onClose={() => v.setSheet('exam')}
        title="Result PDFs"
        subtitle={v.detail?.title}
        footer={<SheetButton grow label="Done" onPress={() => v.setSheet('exam')} />}
        testID="exams-pdfs"
      >
        {v.detail ? <PdfsBody rows={v.detail.pdfRows} flush /> : null}
      </ListSheet>

      {/* Copy last year */}
      <ListSheet
        open={v.sheet === 'copy'}
        onClose={v.copy.cancel}
        title={v.copy.title}
        footer={
          <>
            <SheetButton grow label="Cancel" onPress={v.copy.cancel} />
            <SheetButton
              grow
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
        <CopyBody c={v.copy} flush />
      </ListSheet>

      {/* Class filter */}
      <ListSheet
        open={v.sheet === 'classes'}
        onClose={close}
        title="Show exams for"
        testID="exams-classes"
      >
        <View accessibilityRole="radiogroup">
          {v.clsRows.map((c) => (
            <Pressable
              key={c.cls ?? 'all'}
              accessibilityRole="radio"
              accessibilityState={{ checked: c.on }}
              onPress={c.press}
              className="min-h-14 flex-row items-center gap-3 border-b border-slate-100 px-0.5 py-2"
            >
              <View
                aria-hidden
                className="h-5 w-5 items-center justify-center rounded-full border-2"
                style={{ borderColor: c.on ? INK : '#cbd5e1' }}
              >
                {c.on ? <View className="h-2.5 w-2.5 rounded-full bg-slate-900" /> : null}
              </View>
              <View className="min-w-0 flex-1">
                <Text weight="semibold" className="text-[15px] leading-5">
                  {c.label}
                </Text>
                <Text className="text-[13px] text-slate-500">{c.note}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </ListSheet>

      <FormPage v={v} />
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      onPress={onPress}
      className="h-10 w-10 items-center justify-center rounded-[10px] bg-slate-100"
    >
      <Icon icon={XIcon} size={18} rawColor={INK} />
    </Pressable>
  );
}

function ExamCard({ r }: { r: ExamRowV }) {
  const marks = r.st.k === 'marks';
  return (
    <Pressable
      testID={`exam-card-${r.e.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}, ${r.st.label}. Open`}
      onPress={r.open}
      className="overflow-hidden rounded-[14px] border border-slate-200 bg-white active:bg-slate-50"
    >
      <View className="gap-1 px-3.5 pb-2.5 pt-3">
        <View className="flex-row items-center gap-2">
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            <Text weight="semibold" numberOfLines={1} className="shrink text-base leading-[22px]">
              {r.title}
            </Text>
            {r.e.is_year_end ? <YearEndTag /> : null}
          </View>
          <StagePill st={r.st} small />
        </View>
        <Text tabular className="text-[13px] leading-[18px] text-slate-500">
          {`${r.dates} · ${r.classes}`}
        </Text>
        <Text tabular className="pt-0.5 text-sm leading-5">
          {r.line}
        </Text>
        {marks && r.hasProgress ? (
          <View className="pt-1">
            <Bar ratio={r.p.all ? r.p.done / r.p.all : 0} fill={r.st.bar} />
          </View>
        ) : null}
        {r.st.k === 'upcoming' ? null : <ExamGenProgress examId={r.e.id} />}
      </View>
      <View className="flex-row items-center gap-3 border-t border-slate-100 bg-slate-50 px-3.5 py-2">
        <View className="flex-row items-center gap-1">
          <Icon
            icon={r.e.routine ? Check : XIcon}
            size={14}
            rawColor={r.e.routine ? '#047857' : '#94a3b8'}
          />
          <Text className="text-[13px] text-slate-600">
            {r.e.routine ? 'Routine' : 'No routine'}
          </Text>
        </View>
        <Text tabular className="text-[13px] text-slate-600">
          {r.pdfs === 1 ? '1 result PDF' : `${r.pdfs} result PDFs`}
        </Text>
        <Text numberOfLines={1} className="flex-1 text-right text-[13px] text-slate-500">
          {r.st.note}
        </Text>
      </View>
    </Pressable>
  );
}

/** Add / edit as a full-screen page: ✕ and title on top, Cancel and Save at the bottom. */
function FormPage({ v }: { v: ExamsV }) {
  const insets = useSafeAreaInsets();
  const f = v.form;
  return (
    <AnimatedModal
      visible={v.sheet === 'form' && !!f}
      variant="sheet"
      fullScreen
      scrimOpacity={0}
      onRequestClose={() => f?.cancel()}
    >
      <View className="flex-1 bg-white" style={{ paddingTop: insets.top }} testID="exams-form">
        {f ? (
          <>
            <View className="min-h-14 flex-row items-center gap-2 border-b border-slate-200 px-2">
              <CloseButton onPress={f.cancel} />
              <Text weight="semibold" accessibilityRole="header" className="flex-1 text-lg">
                {f.title}
              </Text>
            </View>
            <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
              <FormBody f={f} wide={false} />
            </ScrollView>
            <View
              className="flex-row gap-2 border-t border-slate-200 px-4 pt-3"
              style={{ paddingBottom: insets.bottom + 12 }}
            >
              <BigButton label="Cancel" onPress={f.cancel} className="flex-1" />
              <BigButton
                primary
                label={f.saving ? 'Saving…' : f.save}
                disabled={f.saving}
                onPress={f.submit}
                className="flex-[2]"
                testID="exams-form-save"
              />
            </View>
          </>
        ) : null}
      </View>
    </AnimatedModal>
  );
}
