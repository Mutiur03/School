/**
 * "Import teachers from Excel" (mockup "Teacher form and pop-ups", boards Import, Import ready,
 * Import problems). Choose: three numbered steps (get the template, fill one row per teacher,
 * choose the file), a dashed drop area and what each column needs. Ready: the file in green,
 * the first teachers, and a line on the passwords. Problems: the file in red, "Nothing was
 * added", and each row and column to fix. Rows are checked on the device, and their emails
 * against the school's teachers, before anything is sent.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Download, FileCheck, FileSpreadsheet } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { XLSX_ACCEPT } from '@/features/import/ImportDialog';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDropZone } from '@/hooks/useDropZone';
import type { PickedFile } from '@/lib/api';
import { pickFile, readPickedBytes } from '@/lib/files/pick-file';
import { readXlsxRows, SpreadsheetError } from '@/lib/files/xlsx';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import {
  TEACHER_IMPORT_GUIDE,
  parseTeacherSheet,
  rowsToFix,
  takenProblems,
  type ImportProblem,
  type ImportRow,
} from '../import';
import { initials, teachersText } from '../model';

const STEPS = [
  { title: 'Get the template', text: 'It has the right columns and one example row.' },
  {
    title: 'Fill one row per teacher',
    text: 'Each teacher needs their own email. Photos and signatures are added later, one by one.',
  },
  {
    title: 'Choose the file',
    text: 'Rows are checked first. Nothing is added until you confirm.',
  },
] as const;

type Checked =
  | { kind: 'ready'; file: string; rows: ImportRow[] }
  | { kind: 'problems'; file: string; problems: ImportProblem[]; total: number };

export function TeacherImportDialog({
  open,
  onClose,
  onTemplate,
  onUpload,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  onTemplate: () => void;
  onUpload: (rows: ImportRow[]) => void;
  busy: boolean;
}) {
  const toast = useToast();
  const { teachers } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const [checked, setChecked] = useState<Checked | null>(null);
  const [reading, setReading] = useState(false);

  const close = () => {
    if (busy) return;
    setChecked(null);
    onClose();
  };
  const read = async (f: PickedFile) => {
    if (!/\.xlsx$/i.test(f.name)) {
      toast.error('Choose an Excel workbook (.xlsx).');
      return;
    }
    setReading(true);
    try {
      const { rows, problems } = parseTeacherSheet(readXlsxRows(await readPickedBytes(f)));
      let all = problems;
      const emails = rows.map((r) => r.input.email);
      if (emails.length) {
        const taken = await teachers.checkEmails(emails).catch(() => []);
        all = [...problems, ...takenProblems(rows, taken)].sort(
          (a, b) => (a.row ?? 0) - (b.row ?? 0),
        );
      }
      setChecked(
        all.length
          ? {
              kind: 'problems',
              file: f.name,
              problems: all,
              total: new Set([
                ...rows.map((r) => r.row),
                ...all.flatMap((p) => (p.row === null ? [] : [p.row])),
              ]).size,
            }
          : { kind: 'ready', file: f.name, rows },
      );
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
  const fix = problems ? rowsToFix(problems) : '';
  const description = ready
    ? 'Checked on this device. Nothing is added until you press the button.'
    : problems
      ? problems.some((p) => p.row !== null)
        ? `${fix} before anything is added.`
        : 'The file needs fixing before anything is added.'
      : 'Add many teachers at once. Each row is one teacher.';
  const primary = ready
    ? busy
      ? 'Adding…'
      : `Add ${teachersText(ready.length)}`
    : problems
      ? reading
        ? 'Reading…'
        : 'Choose the fixed file'
      : 'Add teachers';

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import teachers from Excel"
      description={description}
      footerLayout="row"
      testID="teacher-import"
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
            testID="teacher-import-submit"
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
                        testID="teacher-import-template"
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
              testID="teacher-import-pick"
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
              <View>
                {TEACHER_IMPORT_GUIDE.map((g) => (
                  <View key={g.col} className="flex-row gap-3 border-b border-slate-100 py-2">
                    <Text className="w-[110px] shrink-0 font-mono text-[13px] leading-5">
                      {g.col}
                    </Text>
                    <Text className="flex-1 text-sm leading-5 text-slate-600">{g.text}</Text>
                  </View>
                ))}
              </View>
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
                <Icon icon={FileCheck} size={20} rawColor="#007a55" />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
                  {checked.file}
                </Text>
                <Text
                  weight="medium"
                  className={cn('text-[13px]', ready ? 'text-[#006045]' : 'text-[#9f0712]')}
                >
                  {ready
                    ? `${teachersText(ready.length)} ready to add`
                    : checked.kind === 'problems' && checked.total
                      ? `${checked.total.toLocaleString('en-US')} ${checked.total === 1 ? 'row' : 'rows'} · ${new Set(checked.problems.map((p) => p.row ?? 0)).size.toLocaleString('en-US')} need fixing`
                      : fix}
                </Text>
              </View>
              <Button
                variant="ghost"
                label="Change"
                className="px-2"
                onPress={() => setChecked(null)}
                disabled={busy}
                testID="teacher-import-change"
              />
            </View>

            {ready ? (
              <>
                <View className="overflow-hidden rounded-[14px] border border-slate-200">
                  {ready.slice(0, 3).map((r, i) => (
                    <View
                      key={r.row}
                      className={cn(
                        'min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5',
                        i > 0 && 'border-t border-slate-100',
                      )}
                    >
                      <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-100">
                        <Text weight="semibold" className="text-[13px] text-slate-600">
                          {initials(r.input.name)}
                        </Text>
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text weight="medium" numberOfLines={1} className="text-[15px]">
                          {r.input.name}
                        </Text>
                        <Text numberOfLines={1} className="text-[13px] text-slate-500">
                          {`${r.input.designation} · ${r.input.phone}`}
                        </Text>
                      </View>
                    </View>
                  ))}
                  {ready.length > 3 ? (
                    <View className="min-h-[52px] flex-row items-center gap-3 border-t border-slate-100 px-3.5 py-1.5">
                      <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-100">
                        <Text weight="semibold" className="text-[13px] text-slate-600">
                          +
                        </Text>
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text weight="medium" numberOfLines={1} className="text-[15px]">
                          and {(ready.length - 3).toLocaleString('en-US')} more
                        </Text>
                        <Text numberOfLines={1} className="text-[13px] text-slate-500">
                          All have a name, phone and email
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
                <Text className="text-sm leading-5 text-slate-600">
                  Each teacher gets a password. You see them all on the next screen, once, and
                  they’re saved in one Excel sheet.
                </Text>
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
