/**
 * "Import students from Excel" (mockup "Student form and pop-ups", boards Import, Import ready,
 * Import problems). Choose: three numbered steps (get the template, fill one row per student,
 * choose the file), a dashed drop area (drop or choose on wide screens) and "What each column
 * needs". Ready: the file in green, the first rows and where they go. Problems: the file in red,
 * "Nothing was added", and each row and column to fix in plain words. Every row is checked on
 * the device first; nothing is sent until the button says how many will be added.
 */
import * as shared from '@school/shared-schemas';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown, Download, FileCheck, FileSpreadsheet } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { XLSX_ACCEPT } from '@/features/import/ImportDialog';
import { parseStudentSheet, type StudentImportRow } from '@/features/import/models';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDropZone } from '@/hooks/useDropZone';
import type { PickedFile } from '@/lib/api';
import { pickFile, readPickedBytes } from '@/lib/files/pick-file';
import { readXlsxRows, SpreadsheetError } from '@/lib/files/xlsx';
import { cn } from '@/lib/utils';
import {
  duplicateRolls,
  friendlyError,
  importWhere,
  problemLine,
  rowProblems,
  type RowProblem,
} from './model';

const STEPS = [
  {
    title: 'Get the template',
    text: 'It has the right columns and two example rows.',
  },
  {
    title: 'Fill one row per student',
    text: 'Class and section in each row. Leave optional columns empty if you don’t know them.',
  },
  {
    title: 'Choose the file',
    text: 'Rows are checked here first. Nothing is added until you confirm.',
  },
] as const;

const GUIDE: readonly { col: string; text: string }[] = [
  { col: 'name', text: 'Full name' },
  { col: 'father_name', text: 'Father’s name' },
  { col: 'mother_name', text: 'Mother’s name' },
  { col: 'father_phone', text: '11 digits starting with 01' },
  { col: 'mother_phone', text: 'Optional. 11 digits starting with 01' },
  { col: 'dob', text: 'Date of birth as DD/MM/YYYY' },
  { col: 'religion', text: 'Islam, Hinduism, Christianity or Buddhism' },
  { col: 'class', text: 'Number only, like 6' },
  { col: 'section', text: 'The section’s letter or name. Empty if the class has none' },
  { col: 'roll', text: 'Number, not used in that class yet' },
  { col: 'group', text: 'Science, Commerce or Humanities. Classes 9 to 12 only' },
  { col: 'has_stipend', text: 'Yes or No' },
  { col: 'village … district', text: 'Optional address columns' },
];

type Checked =
  | { kind: 'ready'; file: string; rows: StudentImportRow[] }
  | { kind: 'problems'; file: string; problems: RowProblem[] };

function check(file: string, sheet: string[][]): Checked {
  const r = parseStudentSheet(sheet, shared);
  if (!r.ok) {
    const problems = rowProblems(r.errors).map((p) => ({
      ...p,
      text: p.col ? friendlyError(p.col, p.text) : p.text,
    }));
    return { kind: 'problems', file, problems };
  }
  const dupes = duplicateRolls(r.rows);
  if (dupes.length) return { kind: 'problems', file, problems: dupes };
  return { kind: 'ready', file, rows: r.rows };
}

export function StudentImportDialog({
  open,
  onClose,
  onTemplate,
  onUpload,
  busy,
  year,
}: {
  open: boolean;
  onClose: () => void;
  onTemplate: () => void;
  onUpload: (rows: StudentImportRow[]) => void;
  busy: boolean;
  year: number;
}) {
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const [checked, setChecked] = useState<Checked | null>(null);
  const [reading, setReading] = useState(false);
  const [guide, setGuide] = useState(false);

  const close = () => {
    if (busy) return;
    setChecked(null);
    setGuide(false);
    onClose();
  };
  const read = async (f: PickedFile) => {
    if (!/\.xlsx$/i.test(f.name)) {
      toast.error('Choose an Excel workbook (.xlsx).');
      return;
    }
    setReading(true);
    try {
      setChecked(check(f.name, readXlsxRows(await readPickedBytes(f))));
    } catch (e) {
      toast.error(e instanceof SpreadsheetError ? e.message : 'This file couldn’t be read.');
    } finally {
      setReading(false);
    }
  };
  const choose = async () => {
    if (reading || busy) return;
    const f = await pickFile(XLSX_ACCEPT);
    if (f) await read(f);
  };
  const drop = useDropZone(XLSX_ACCEPT, (files) => files[0] && void read(files[0]), {
    disabled: reading || busy || !open,
  });

  const ready = checked?.kind === 'ready' ? checked.rows : null;
  const problems = checked?.kind === 'problems' ? checked.problems : null;
  const rowsToFix = problems ? problemLine(problems) : '';
  const description = ready
    ? 'Checked on this device. Nothing is added until you press the button.'
    : problems
      ? `${rowsToFix.replace(' to fix', '')} ${rowsToFix.startsWith('1 ') ? 'needs' : 'need'} fixing before anything is added.`
      : 'Add a whole class at once. Each row is one student.';
  const primary = ready
    ? busy
      ? 'Adding…'
      : `Add ${ready.length.toLocaleString('en-US')} ${ready.length === 1 ? 'student' : 'students'}`
    : problems
      ? reading
        ? 'Reading…'
        : 'Choose the fixed file'
      : 'Add students';

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import students from Excel"
      description={
        problems && !problems.some((p) => p.row !== null)
          ? 'The file needs fixing before anything is added.'
          : description
      }
      footerLayout="row"
      testID="student-import"
      footer={
        <>
          <Button
            variant="outline"
            size="lg"
            label="Cancel"
            onPress={close}
            disabled={busy}
            className={phone ? 'flex-1' : undefined}
          />
          <Button
            size="lg"
            label={primary}
            disabled={(!ready && !problems) || busy || reading}
            onPress={() => (ready ? onUpload(ready) : void choose())}
            className={phone ? 'flex-1' : undefined}
            testID="student-import-submit"
          />
        </>
      }
    >
      <View className="gap-4">
        {!checked ? (
          <>
            <View className="gap-3">
              {STEPS.map((s, i) => (
                <View key={s.title} className="flex-row items-start gap-3">
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-slate-100">
                    <Text weight="semibold" className="text-sm">
                      {i + 1}
                    </Text>
                  </View>
                  <View className="min-w-0 flex-1 gap-1.5 pt-[3px]">
                    <Text weight="semibold" className="text-[15px] leading-5">
                      {s.title}
                    </Text>
                    <Text className="text-sm leading-5 text-slate-600">{s.text}</Text>
                    {i === 0 ? (
                      <Button
                        variant="outline"
                        icon={Download}
                        label="Get the Excel template"
                        onPress={onTemplate}
                        className="self-start"
                        testID="student-import-template"
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
            <Pressable
              ref={drop.ref}
              accessibilityRole="button"
              accessibilityLabel="Choose Excel file"
              onPress={() => void choose()}
              disabled={reading || busy}
              testID="student-import-pick"
              className={cn(
                'items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed p-4',
                phone ? 'min-h-[120px]' : 'min-h-[148px]',
                drop.over ? 'border-slate-900 bg-slate-100' : 'border-slate-300 bg-slate-50',
              )}
            >
              <Icon icon={FileSpreadsheet} size={28} rawColor="#475569" />
              <Text weight="semibold" className="text-[15px]">
                {reading
                  ? 'Reading the file…'
                  : phone
                    ? 'Choose Excel file'
                    : 'Drop the Excel file here, or choose it'}
              </Text>
              <Text className="text-[13px] text-slate-500">Excel workbook (.xlsx)</Text>
            </Pressable>
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: guide }}
                onPress={() => setGuide((g) => !g)}
                className="min-h-11 flex-row items-center justify-between"
                testID="student-import-guide"
              >
                <Text weight="semibold" className="text-[15px]">
                  What each column needs
                </Text>
                <View style={{ transform: [{ rotate: guide ? '180deg' : '0deg' }] }}>
                  <Icon icon={ChevronDown} size={18} rawColor="#64748b" />
                </View>
              </Pressable>
              {guide ? (
                <View className="border-t border-slate-100">
                  {GUIDE.map((g) => (
                    <View key={g.col} className="flex-row gap-3 border-b border-slate-100 py-2">
                      <Text className="w-[120px] shrink-0 font-mono text-[13px] leading-5">
                        {g.col}
                      </Text>
                      <Text className="flex-1 text-sm leading-5 text-slate-600">{g.text}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </>
        ) : (
          <>
            <View
              className={cn(
                'flex-row items-center gap-3 rounded-[14px] border px-3.5 py-3',
                ready ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50',
              )}
            >
              <View className="h-10 w-10 items-center justify-center rounded-[10px] border border-slate-200 bg-white">
                <Icon icon={FileCheck} size={20} rawColor={ready ? '#007a55' : '#c10007'} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
                  {checked.file}
                </Text>
                <Text
                  weight="medium"
                  className={cn('text-[13px]', ready ? 'text-emerald-700' : 'text-red-700')}
                >
                  {ready
                    ? `${ready.length.toLocaleString('en-US')} ${ready.length === 1 ? 'student' : 'students'} ready to add`
                    : rowsToFix}
                </Text>
              </View>
              <Button
                variant="ghost"
                label="Change"
                className="px-2"
                onPress={() => setChecked(null)}
                disabled={busy}
                testID="student-import-change"
              />
            </View>

            {ready ? (
              <>
                <View className="gap-2">
                  <Text
                    weight="semibold"
                    className="text-xs uppercase tracking-wider text-slate-500"
                  >
                    First rows
                  </Text>
                  <View className="overflow-hidden rounded-[14px] border border-slate-200">
                    {ready.slice(0, 3).map((r, i) => (
                      <View
                        key={`${r.roll}-${i}`}
                        className={cn(
                          'min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5',
                          i > 0 && 'border-t border-slate-100',
                        )}
                      >
                        <View className="h-[38px] w-8 items-center justify-center rounded-[8px] bg-slate-100">
                          <Text weight="semibold" className="text-[13px] text-slate-600">
                            {r.name.trim().charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View className="min-w-0 flex-1">
                          <Text weight="medium" numberOfLines={1} className="text-[15px]">
                            {r.name}
                          </Text>
                          <Text numberOfLines={1} className="text-[13px] text-slate-500">
                            Father: {r.father_name}
                          </Text>
                        </View>
                        <Text weight="semibold" tabular className="text-sm">
                          Roll {r.roll}
                        </Text>
                      </View>
                    ))}
                    {ready.length > 3 ? (
                      <View className="border-t border-slate-100 bg-slate-50 px-3.5 py-2.5">
                        <Text className="text-[13px] text-slate-500">
                          and {(ready.length - 3).toLocaleString('en-US')} more
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <Text className="text-sm leading-5 text-slate-600">{importWhere(ready, year)}</Text>
              </>
            ) : null}

            {problems ? (
              <>
                <Text className="text-sm leading-5 text-slate-600">
                  Nothing was added. Fix these rows in Excel, save, and choose the file again.
                </Text>
                <View className="overflow-hidden rounded-[14px] border border-red-200">
                  {problems.slice(0, 20).map((p, i) => (
                    <View
                      key={`${p.row}-${p.col}-${i}`}
                      className={cn(
                        'flex-row gap-3 bg-white px-3.5 py-3',
                        i > 0 && 'border-t border-red-100',
                      )}
                    >
                      {p.row !== null ? (
                        <Text weight="semibold" className="w-14 text-[13px] leading-5 text-red-800">
                          Row {p.row}
                        </Text>
                      ) : null}
                      <View className="min-w-0 flex-1 gap-0.5">
                        {p.col ? (
                          <Text className="font-mono text-[13px] leading-[18px]">{p.col}</Text>
                        ) : null}
                        <Text className="text-sm leading-5 text-slate-600">{p.text}</Text>
                      </View>
                    </View>
                  ))}
                  {problems.length > 20 ? (
                    <View className="min-h-11 justify-center border-t border-slate-100 px-3.5">
                      <Text className="text-[13px] text-slate-500">
                        and {problems.length - 20} more
                      </Text>
                    </View>
                  ) : null}
                </View>
              </>
            ) : null}
          </>
        )}
      </View>
    </Dialog>
  );
}
