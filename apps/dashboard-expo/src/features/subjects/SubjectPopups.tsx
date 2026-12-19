/**
 * Subject pop-ups (mockup "Subjects"): delete a subject, the stop when a subject still has
 * papers, and copying last year's subjects into an empty year.
 */
import { View } from 'react-native';
import { AlertTriangle, Copy, Trash2 } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Confirm } from '@/features/students/popups/ConfirmPopups';
import { IconTile } from '@/features/students/popups/parts';
import type { Subject } from '@/lib/api';
import { cn } from '@/lib/utils';

function Lines({
  rows,
}: {
  rows: readonly { key: string | number; left: string; right: string }[];
}) {
  return (
    <View className="overflow-hidden rounded-[14px] border border-slate-200">
      {rows.map((r, i) => (
        <View
          key={r.key}
          className={cn(
            'min-h-11 flex-row items-center gap-3 px-3.5 py-2',
            i > 0 && 'border-t border-slate-100',
          )}
        >
          <Text weight="medium" numberOfLines={1} className="min-w-0 flex-1 text-sm">
            {r.left}
          </Text>
          <Text tabular className="text-[13px] text-slate-500">
            {r.right}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function DeleteSubjectPopup({
  subject,
  classLabel,
  busy,
  onClose,
  onConfirm,
}: {
  subject: Subject | null;
  classLabel: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const name = subject?.name ?? '';
  return (
    <Confirm
      open={subject !== null}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={Trash2} tone="red" />}
      title={`Delete ${name}?`}
      description={`Marks entered for ${name} in ${classLabel} for every ${subject?.year ?? ''} exam are deleted too. This can’t be undone.`}
      primary={busy ? 'Deleting…' : 'Delete subject'}
      onPrimary={onConfirm}
      danger
      testID="subject-delete-confirm"
    />
  );
}

export function HasPapersPopup({
  subject,
  papers,
  onClose,
}: {
  subject: Subject | null;
  papers: readonly Subject[];
  onClose: () => void;
}) {
  const name = subject?.name ?? '';
  return (
    <Confirm
      open={subject !== null}
      onClose={onClose}
      tile={<IconTile icon={AlertTriangle} tone="amber" />}
      title={`${name} has ${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}`}
      description={`Delete its papers first. Papers left without ${name} would show on marksheets with no subject to add up into.`}
      primary="OK"
      onPrimary={onClose}
      secondary={null}
      testID="subject-has-papers"
    >
      <Lines
        rows={papers.map((p) => ({
          key: p.id,
          left: p.name,
          right: `${p.full_mark} · pass ${p.pass_mark}`,
        }))}
      />
    </Confirm>
  );
}

export function CopyYearPopup({
  open,
  from,
  to,
  count,
  classes,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  from: number;
  to: number;
  count: number;
  /** "Class Nine" with its subject count, in school order. */
  classes: readonly { label: string; count: number }[];
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const shown = classes.slice(0, 3);
  const more = classes.length - shown.length;
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={Copy} tone="slate" />}
      title={`Copy ${from} subjects to ${to}?`}
      description={`All ${count} subjects of ${classes.length} ${classes.length === 1 ? 'class' : 'classes'} are copied, with their papers, marks and groups. You can change any of them after.`}
      primary={busy ? 'Copying…' : `Copy ${count} subjects`}
      onPrimary={onConfirm}
      testID="subjects-copy-confirm"
    >
      <View className="gap-2">
        <Lines
          rows={shown.map((c) => ({
            key: c.label,
            left: c.label,
            right: `${c.count} ${c.count === 1 ? 'subject' : 'subjects'}`,
          }))}
        />
        {more > 0 ? (
          <Text className="text-[13px] text-slate-500">
            and {more} more {more === 1 ? 'class' : 'classes'}
          </Text>
        ) : null}
      </View>
    </Confirm>
  );
}
