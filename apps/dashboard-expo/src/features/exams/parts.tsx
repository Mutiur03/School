/**
 * Pieces the phone and wide exams screens share: status pill, Year end tag, the exam's details
 * (dates, results, marks entered, routine, result PDFs, delete), the add / edit form, the copy
 * list, the result PDF rows, the toast and the centred dialog used on tablets and laptops.
 */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { DateInput } from '@/components/ui/DateInput';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  XIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { CopyV, DetailV, FormV, PdfRowV, ResultsCardV } from './ExamsScreen';
import type { StageView } from './stage';

export const INK = '#0f172a';
export const MUTED = '#64748b';
export const RED = '#c10007';

export function StagePill({ st, small }: { st: StageView; small?: boolean }) {
  return (
    <View
      className={cn(
        'shrink-0 self-start rounded-full border',
        small ? 'px-2.5 py-0.5' : 'px-2.5 py-[3px]',
      )}
      style={{ borderColor: st.bd, backgroundColor: st.bg }}
    >
      <Text weight="semibold" className="text-xs" style={{ color: st.fg }}>
        {st.label}
      </Text>
    </View>
  );
}

export function YearEndTag() {
  return (
    <View className="shrink-0 rounded-full bg-[#eef2ff] px-2 py-px">
      <Text weight="semibold" className="text-xs text-[#3730a3]">
        Year end
      </Text>
    </View>
  );
}

/** 6px bar. */
export function Bar({
  ratio,
  fill,
  track = '#e2e8f0',
}: {
  ratio: number;
  fill: string;
  track?: string;
}) {
  return (
    <View
      aria-hidden
      className="h-1.5 overflow-hidden rounded-full"
      style={{ backgroundColor: track }}
    >
      <View
        className="h-1.5"
        style={{
          width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`,
          backgroundColor: fill,
        }}
      />
    </View>
  );
}

export function SmallButton({
  label,
  icon,
  onPress,
  danger,
  grow,
  iconOnly,
  disabled,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  danger?: boolean;
  grow?: boolean;
  /** Square icon button; `label` is read out. */
  iconOnly?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const fg = danger ? RED : INK;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-10 flex-row items-center justify-center gap-1.5 rounded-[10px] border bg-white px-3 hover:bg-slate-50 active:bg-slate-50',
        danger ? 'border-[#ffc9c9]' : 'border-slate-300',
        grow && 'flex-1',
        iconOnly && 'w-10 px-0',
        disabled && 'opacity-50',
      )}
    >
      {icon ? <Icon icon={icon} size={15} rawColor={fg} /> : null}
      {!iconOnly ? (
        <Text weight="semibold" className="text-sm" style={{ color: fg }}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Dark or outlined 44–48px button (sheet and dialog footers, empty state). */
/** Floating "Add exam" button at the bottom right of the phone exams list (tablet and laptop keep it in the top bar). */
export function AddFab({
  onPress,
  bottom = 16,
  right = 16,
}: {
  onPress: () => void;
  bottom?: number;
  right?: number;
}) {
  return (
    <Pressable
      testID="exams-add"
      accessibilityRole="button"
      accessibilityLabel="Add an exam"
      onPress={onPress}
      className="absolute z-20 min-h-14 flex-row items-center gap-2 rounded-[16px] bg-slate-900 pl-[18px] pr-[22px] active:opacity-80"
      style={{ bottom, right, boxShadow: '0 6px 16px rgba(15, 23, 42, 0.28)' }}
    >
      <Icon icon={Plus} size={20} rawColor="#ffffff" />
      <Text weight="semibold" className="text-[15px] text-white">
        Add exam
      </Text>
    </Pressable>
  );
}

export function BigButton({
  label,
  onPress,
  primary,
  disabled,
  icon,
  className,
  testID,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  className?: string;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-12 flex-row items-center justify-center gap-2 rounded-[12px] px-5 active:opacity-80',
        primary ? 'bg-slate-900' : 'border border-slate-300 bg-white',
        disabled && 'opacity-50',
        className,
      )}
    >
      {icon ? <Icon icon={icon} size={16} rawColor={primary ? '#ffffff' : INK} /> : null}
      <Text
        weight="semibold"
        className={cn('text-[15px]', primary ? 'text-white' : 'text-slate-900')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Section({
  title,
  children,
  label,
}: {
  title?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <View accessibilityLabel={label} className="gap-2">
      {title ? (
        <Text weight="semibold" accessibilityRole="header" className="text-[15px] leading-5">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const RES_TONE: Record<
  ResultsCardV['tone'],
  { bd: string; bg: string; tile: string; fg: string; icon: LucideIcon }
> = {
  published: { bd: '#a4f4cf', bg: '#ecfdf5', tile: '#d0fae5', fg: '#007a55', icon: Check },
  marks: { bd: '#fee685', bg: '#fffbeb', tile: '#fef3c6', fg: '#bb4d00', icon: EyeOff },
  idle: { bd: '#e2e8f0', bg: '#f8fafc', tile: '#e2e8f0', fg: '#475569', icon: Clock },
};

/** The exam's details: the body of the phone sheet, the tablet dialog and the laptop panel. */
export function ExamDetail({ d, flush }: { d: DetailV; flush?: boolean }) {
  const r = d.results;
  const t = RES_TONE[r.tone];
  return (
    <View className={cn('gap-3.5 pb-5 pt-3.5', !flush && 'px-4')}>
      {/* Dates */}
      <View
        accessibilityLabel="Dates"
        className="overflow-hidden rounded-[12px] border border-slate-200"
      >
        {d.dates.map((x) => (
          <View
            key={x.l}
            className="min-h-11 flex-row items-center gap-2.5 border-b border-slate-100 px-3"
          >
            <Text className="w-[120px] shrink-0 text-sm text-slate-500">{x.l}</Text>
            <Text weight="medium" tabular className="flex-1 text-right text-sm">
              {x.v}
            </Text>
          </View>
        ))}
        <View className="flex-row items-center gap-2 px-3 py-2.5">
          <Text className="flex-1 text-sm text-slate-600">{d.classCount}</Text>
          <SmallButton label="Edit exam" icon={Pencil} onPress={d.edit} testID="exam-edit" />
        </View>
        <View className="flex-row flex-wrap gap-1.5 px-3 pb-3">
          {d.classChips.map((c) => (
            <View key={c} className="rounded-full bg-slate-100 px-2.5 py-1">
              <Text weight="medium" className="text-[13px] text-slate-700">
                {c}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Results */}
      <View
        accessibilityLabel="Results"
        className="rounded-[12px] border"
        style={{ borderColor: t.bd, backgroundColor: t.bg }}
      >
        <View className="flex-row items-center gap-2.5 py-2.5 pl-3 pr-2.5">
          <View
            aria-hidden
            className="h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
            style={{ backgroundColor: t.tile }}
          >
            <Icon icon={t.icon} size={18} rawColor={t.fg} />
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-[15px] leading-5">
              {r.title}
            </Text>
            <Text className="text-[13px] leading-[18px] text-slate-600">{r.text}</Text>
          </View>
          {r.button ? (
            <Pressable
              testID={r.button.primary ? 'exam-publish' : 'exam-hide'}
              accessibilityRole="button"
              onPress={r.button.press}
              className={cn(
                'min-h-11 shrink-0 items-center justify-center rounded-[12px] px-3.5 active:opacity-80',
                r.button.primary ? 'bg-slate-900' : 'border border-slate-300 bg-white',
              )}
            >
              <Text
                weight="semibold"
                className={cn('text-sm', r.button.primary ? 'text-white' : 'text-slate-900')}
              >
                {r.button.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {r.bar ? (
          <View accessibilityRole="progressbar" className="gap-1.5 px-3 pb-2.5">
            <View className="flex-row">
              <Text className="flex-1 text-[13px] leading-[18px] text-slate-600">{r.bar.text}</Text>
              <Text weight="semibold" tabular className="text-[13px]">
                {r.bar.count}
              </Text>
            </View>
            <Bar ratio={r.bar.ratio} fill="#059669" track="#d0fae5" />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={d.openResults}
          className="min-h-11 flex-row items-center gap-2 rounded-b-[12px] border-t bg-white px-3 hover:bg-slate-50"
          style={{ borderTopColor: t.bd }}
        >
          <Icon icon={FileText} size={16} rawColor={INK} />
          <Text weight="semibold" className="flex-1 text-sm">
            Open results page
          </Text>
          <Icon icon={ChevronRight} size={16} rawColor={MUTED} />
        </Pressable>
      </View>

      {/* Marks entered */}
      <View accessibilityLabel="Marks entered">
        <Text weight="semibold" accessibilityRole="header" className="pb-0.5 text-[15px] leading-5">
          Marks entered
        </Text>
        <Text className="pb-1.5 text-[13px] leading-[18px] text-slate-500">{d.progressHead}</Text>
        {d.progressRows.map((row) => (
          <Pressable
            key={row.cls}
            accessibilityRole="button"
            accessibilityLabel={`${row.label}: ${row.text} have every mark. Enter marks`}
            onPress={row.press}
            className="min-h-[52px] flex-row items-center gap-2.5 border-b border-slate-100 py-1.5 hover:bg-slate-50"
          >
            <Text weight="semibold" numberOfLines={1} className="w-14 shrink-0 text-sm">
              {row.label}
            </Text>
            <View className="min-w-0 flex-1 gap-[5px]">
              <Text
                tabular
                className="text-[13px] leading-4"
                style={{ color: row.done ? '#047857' : INK }}
              >
                {row.text}
              </Text>
              <Bar ratio={row.ratio} fill={row.done ? '#10b981' : '#f59e0b'} />
            </View>
            <Icon icon={ChevronRight} size={16} rawColor={MUTED} />
          </Pressable>
        ))}
      </View>

      {/* Routine */}
      <Section title="Exam routine" label="Routine">
        <View className="gap-2.5 rounded-[12px] border border-slate-200 p-3">
          <View className="flex-row items-center gap-2.5">
            <View
              aria-hidden
              className="h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#fef2f2]"
            >
              <Icon icon={FileText} size={18} rawColor={RED} />
            </View>
            <View className="min-w-0 flex-1">
              <Text weight="semibold" numberOfLines={1} className="text-sm leading-[19px]">
                {d.routine ? d.routine.name : 'No routine yet'}
              </Text>
              <Text className="text-[13px] leading-[18px] text-slate-500">
                {d.routine
                  ? d.routine.note
                  : 'Upload the exam routine as a PDF so students and the website can see it.'}
              </Text>
            </View>
          </View>
          {d.routineUploading ? (
            <View accessibilityRole="progressbar" className="flex-row items-center gap-2">
              <ActivityIndicator size="small" color={INK} />
              <Text tabular className="text-[13px] text-slate-600">
                {d.routineUploading}
              </Text>
            </View>
          ) : d.routine ? (
            <View className="flex-row gap-1.5">
              <SmallButton label="Open" icon={ExternalLink} grow onPress={d.openRoutine} />
              <SmallButton label="Save" icon={Download} grow onPress={d.saveRoutine} />
              <SmallButton
                label="Replace"
                grow
                onPress={d.uploadRoutine}
                testID="exam-routine-replace"
              />
              <SmallButton
                label="Remove routine"
                icon={Trash2}
                danger
                iconOnly
                onPress={d.removeRoutine}
              />
            </View>
          ) : (
            <Pressable
              testID="exam-routine-upload"
              accessibilityRole="button"
              onPress={d.uploadRoutine}
              className="min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] border border-dashed border-slate-400 bg-slate-50 hover:bg-slate-100"
            >
              <Icon icon={Upload} size={16} rawColor={INK} />
              <Text weight="semibold" className="text-sm">
                Upload routine PDF
              </Text>
            </Pressable>
          )}
        </View>
      </Section>

      {/* Result PDFs */}
      <Section title="Result PDFs by class" label="Result PDFs">
        <Pressable
          testID="exam-result-pdfs"
          accessibilityRole="button"
          onPress={d.openPdfs}
          className="min-h-[60px] flex-row items-center gap-2.5 rounded-[12px] border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
        >
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-sm leading-[19px]">
              {d.pdfText}
            </Text>
            <Text className="text-[13px] leading-[18px] text-slate-500">
              Students of a class with a PDF see it, even before you publish.
            </Text>
          </View>
          <Text weight="semibold" className="text-sm">
            Manage
          </Text>
          <Icon icon={ChevronRight} size={16} rawColor={MUTED} />
        </Pressable>
      </Section>

      <Pressable
        testID="exam-delete"
        accessibilityRole="button"
        onPress={d.remove}
        className="min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] border border-[#ffc9c9] bg-white hover:bg-red-50"
      >
        <Icon icon={Trash2} size={16} rawColor={RED} />
        <Text weight="semibold" className="text-sm text-[#c10007]">
          Delete exam
        </Text>
      </Pressable>
    </View>
  );
}

/** One class in "Result PDFs": file name, then View / Replace / delete, or Upload. */
function PdfRow({ r }: { r: PdfRowV }) {
  return (
    <View className="gap-2 border-b border-slate-100 py-2.5">
      <View className="flex-row items-center gap-2.5">
        <View className="min-w-0 flex-1">
          <Text weight="semibold" className="text-[15px] leading-5">
            {r.label}
          </Text>
          <Text
            numberOfLines={1}
            className={cn(
              'text-[13px] leading-[18px]',
              r.file ? 'text-slate-900' : 'text-slate-500',
            )}
          >
            {r.uploading ? 'Uploading…' : r.file ? r.file.file_name : 'No PDF uploaded'}
          </Text>
        </View>
        {r.uploading ? (
          <ActivityIndicator size="small" color={INK} />
        ) : r.file ? (
          <View className="flex-row gap-1.5">
            <SmallButton label="View" onPress={r.view} />
            <SmallButton label="Replace" onPress={r.upload} />
            <SmallButton
              label={`Delete the ${r.label} result PDF`}
              icon={Trash2}
              danger
              iconOnly
              onPress={r.remove}
            />
          </View>
        ) : (
          <SmallButton
            label="Upload"
            icon={Upload}
            onPress={r.upload}
            testID={`exam-result-file-${r.cls}`}
          />
        )}
      </View>
    </View>
  );
}

export function PdfsBody({ rows, flush }: { rows: PdfRowV[]; flush?: boolean }) {
  return (
    <View className={cn('gap-2 pb-2 pt-1', !flush && 'px-4')}>
      <Text className="text-sm leading-5 text-slate-600">
        Students of a class with a result PDF see the PDF, even before you publish. After you
        publish they see their own results too.
      </Text>
      {rows.map((r) => (
        <PdfRow key={r.cls} r={r} />
      ))}
    </View>
  );
}

export function CopyBody({ c, flush }: { c: CopyV; flush?: boolean }) {
  return (
    <View className={cn('gap-2.5 pb-2 pt-1', !flush && 'px-4')}>
      <Text className="text-sm leading-5 text-slate-600">{c.note}</Text>
      <View>
        {c.rows.map((r) => (
          <Pressable
            key={r.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: r.on }}
            onPress={r.press}
            className="min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-0.5 py-2"
          >
            <View
              aria-hidden
              className="h-[22px] w-[22px] items-center justify-center rounded-[6px] border-2"
              style={{
                borderColor: r.on ? INK : '#94a3b8',
                backgroundColor: r.on ? INK : '#ffffff',
              }}
            >
              {r.on ? <Icon icon={Check} size={14} rawColor="#ffffff" /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-1.5">
                <Text weight="semibold" className="text-[15px] leading-5">
                  {r.name}
                </Text>
                {r.ye ? <YearEndTag /> : null}
              </View>
              <Text tabular className="text-[13px] leading-[18px] text-slate-500">
                {`${r.classes} · ${r.dates}`}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Note({ text, tone }: { text: string; tone: 'blue' | 'amber' | 'red' }) {
  const c =
    tone === 'blue'
      ? { bd: '#bedbff', bg: '#eff6ff', fg: '#1c398e', icon: RefreshCw }
      : tone === 'amber'
        ? { bd: '#fee685', bg: '#fffbeb', fg: '#7b3306', icon: AlertTriangle }
        : { bd: '#ffc9c9', bg: '#fef2f2', fg: '#82181a', icon: AlertTriangle };
  return (
    <View
      accessibilityRole={tone === 'red' ? 'alert' : undefined}
      className="flex-row gap-2.5 rounded-[12px] border px-3 py-2.5"
      style={{ borderColor: c.bd, backgroundColor: c.bg }}
    >
      <Icon icon={c.icon} size={18} rawColor={c.fg} />
      <Text className="flex-1 text-sm leading-5" style={{ color: c.fg }}>
        {text}
      </Text>
    </View>
  );
}

function Chip({
  label,
  on,
  onPress,
  check,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  check?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'min-h-10 flex-row items-center gap-1.5 rounded-[10px] border px-3.5',
        on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
      )}
    >
      {check && on ? <Icon icon={Check} size={14} rawColor="#ffffff" /> : null}
      <Text
        weight="semibold"
        tabular
        className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const Err = ({ text }: { text?: string }) =>
  text ? (
    <Text accessibilityRole="alert" className="text-[13px] text-[#c10007]">
      {text}
    </Text>
  ) : null;

/** Add / edit exam: session, type, classes and dates. */
export function FormBody({ f, wide }: { f: FormV; wide: boolean }) {
  return (
    <View className={cn('gap-[18px] pb-5 pt-3.5', wide ? 'px-5' : 'px-4')}>
      {f.notes.map((n) => (
        <Note key={n.text} text={n.text} tone={n.tone} />
      ))}

      <View accessibilityLabel="Session" className="gap-2">
        <Text weight="semibold" className="text-sm">
          Session
        </Text>
        <View className="flex-row gap-1.5">
          {f.years.map((y) => (
            <Chip key={y.year} label={String(y.year)} on={y.on} onPress={y.press} />
          ))}
        </View>
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel="Exam type" className="gap-2">
        <View>
          <Text weight="semibold" className="text-sm">
            Exam type <Text className="text-[#c10007]">*</Text>
          </Text>
          <Text className="text-[13px] text-slate-500">{f.typeNote}</Text>
        </View>
        {f.noTypes ? (
          <Note
            tone="amber"
            text="No exam types are set up for this school yet. Ask the platform admin to add them."
          />
        ) : null}
        {f.typesLoading ? <ActivityIndicator size="small" color={INK} /> : null}
        <View className={cn('gap-1.5', wide && 'flex-row flex-wrap')}>
          {f.types.map((t) => (
            <Pressable
              key={t.t.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: t.on, disabled: t.disabled }}
              onPress={t.press}
              className={cn(
                'min-h-[52px] flex-row items-center gap-3 rounded-[12px] border px-3 py-1.5',
                t.on ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white',
                t.disabled && 'opacity-50',
                wide && 'min-w-[220px] flex-1 basis-[45%]',
              )}
            >
              <View
                aria-hidden
                className="h-5 w-5 items-center justify-center rounded-full border-2"
                style={{ borderColor: t.on ? INK : '#cbd5e1' }}
              >
                {t.on ? <View className="h-2.5 w-2.5 rounded-full bg-slate-900" /> : null}
              </View>
              <View className="min-w-0 flex-1">
                <Text weight="semibold" className="text-[15px] leading-5">
                  {t.t.name}
                </Text>
                {t.note ? (
                  <Text className="text-[13px] leading-[17px] text-slate-500">{t.note}</Text>
                ) : null}
              </View>
              {t.t.is_year_end ? <YearEndTag /> : null}
            </Pressable>
          ))}
        </View>
        <Err text={f.typeErr} />
      </View>

      <View accessibilityLabel="Classes" className="gap-2">
        <View className="flex-row items-center">
          <Text weight="semibold" className="flex-1 text-sm">
            Classes <Text className="text-[#c10007]">*</Text>
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={f.toggleAll}
            className="min-h-9 justify-center px-2"
          >
            <Text weight="semibold" className="text-sm text-[#1d4ed8]">
              {f.allLabel}
            </Text>
          </Pressable>
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          {f.classes.map((c) => (
            <Chip key={c.cls} label={c.label} on={c.on} onPress={c.press} check />
          ))}
        </View>
        <Err text={f.clsErr} />
        {f.clash ? <Note tone="red" text={f.clash} /> : null}
      </View>

      <View className="flex-row flex-wrap gap-3">
        {f.dates.map((x) => (
          <View key={x.k} className="min-w-[140px] flex-1 basis-[45%] gap-1.5">
            <Text weight="semibold" className="text-sm">
              {x.label}
              {x.required ? <Text className="text-[#c10007]"> *</Text> : null}
            </Text>
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <DateInput
                  label={x.label}
                  value={x.value}
                  invalid={!!x.err}
                  onChange={x.set}
                  testID={`exam-${x.k}`}
                />
              </View>
              {!x.required && x.value ? (
                <SmallButton label="Clear date" icon={XIcon} iconOnly onPress={() => x.set('')} />
              ) : null}
            </View>
            {x.err ? (
              <Err text={x.err} />
            ) : x.hint ? (
              <Text className="text-[13px] text-slate-500">{x.hint}</Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Dark (or red) toast near the bottom. */
export function ExamToast({ toast }: { toast: { text: string; bad: boolean } }) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className={cn(
        'flex-row items-center gap-2.5 rounded-[12px] px-3.5 py-3',
        toast.bad ? 'bg-[#c10007]' : 'bg-slate-900',
      )}
      style={{ boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.5)' }}
    >
      <Icon
        icon={toast.bad ? AlertTriangle : Check}
        size={18}
        rawColor={toast.bad ? '#ffffff' : '#34d399'}
      />
      <Text className="flex-1 text-sm leading-5 text-white">{toast.text}</Text>
    </View>
  );
}

/** Centred dialog on tablets and laptops: title row (with ✕), a body that scrolls, a footer. */
export function CenterDialog({
  open,
  onClose,
  width,
  title,
  head,
  footer,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  width: number;
  title: string;
  /** Drawn under the title (status pill and note). */
  head?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const win = useWindowDimensions();
  return (
    <AnimatedModal visible={open} variant="center" scrimOpacity={0.45} onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center p-6">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID={testID}
          accessibilityViewIsModal
          className="w-full overflow-hidden rounded-[16px] bg-white"
          style={{
            maxWidth: width,
            maxHeight: win.height - 48,
            boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.35)',
          }}
        >
          <View className="flex-row items-start gap-2 border-b border-slate-100 pb-3 pl-5 pr-3 pt-4">
            <View className="min-w-0 flex-1 gap-1.5">
              <Text weight="bold" accessibilityRole="header" className="text-xl leading-[26px]">
                {title}
              </Text>
              {head}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              className="h-10 w-10 items-center justify-center rounded-[10px] bg-slate-100"
            >
              <Icon icon={XIcon} size={18} rawColor={INK} />
            </Pressable>
          </View>
          <ScrollView className="shrink">{children}</ScrollView>
          {footer ? (
            <View className="flex-row justify-end gap-2 border-t border-slate-200 px-5 pb-4 pt-3">
              {footer}
            </View>
          ) : null}
        </View>
      </View>
    </AnimatedModal>
  );
}

/** Status pill, Year end tag and the stage note, under an exam's title. */
export function StageLine({ st, ye }: { st: StageView; ye: boolean }) {
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      <StagePill st={st} />
      {ye ? <YearEndTag /> : null}
      <Text className="text-[13px] text-slate-500">{st.note}</Text>
    </View>
  );
}
