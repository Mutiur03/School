/**
 * One admission form or registration: status, the parent to call, a note while the student hasn't
 * confirmed, then every filled answer in groups. Wide screens: a 760px dialog with the groups in
 * two columns. Phones: a full screen with back, a ⋯ menu and the two main actions at the bottom.
 */
import { useRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Ellipsis,
  FileText,
  LockOpen,
  Trash2,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { DangerButton, FinanceDialog, Note } from '@/features/finance/kit';
import { Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import type { DetailSection } from '../admission-model';
import { ActionMenu, ConfirmPill, FormPhoto, IconButton, type ActionItem } from './parts';

export interface FormDetailData {
  id: string;
  name: string;
  photo: string | null;
  confirmed: boolean;
  /** "20 Dec, 09:30". */
  saved: string;
  /** Under the title on wide screens: "Class Seven" or "Class 9, Section C, roll 8". */
  place: string;
  /** Beside the photo on phones: "Class Seven, ABCD3008". */
  phonePlace: string;
  /** "Rehana Begum, mother: 01811000004". */
  contact: string | null;
  sections: DetailSection[];
}

/** One PDF a form can be opened as. */
export interface PdfChoice {
  /** `saved`: the copy kept since it was confirmed; `now`: made now from today's settings. */
  kind: 'saved' | 'now';
  /** Under its label: when the copy was kept, or why there isn't one. */
  sub?: string;
  open: () => void;
}

export interface FormActions {
  /** The saved copy first, when there is one. */
  pdfs: readonly PdfChoice[];
  /** Confirms for the student, or opens a confirmed one for changes. */
  toggle: () => void;
  remove: () => void;
}

/** Open for each PDF choice; with two, the labels say which copy is which. */
export function pdfItems(pdfs: readonly PdfChoice[]): ActionItem[] {
  const two = pdfs.length > 1;
  const name = (c: PdfChoice) =>
    c.kind === 'saved' ? 'saved PDF' : two ? 'PDF with current settings' : 'PDF';
  return pdfs.map((c) => ({
    icon: FileText,
    label: `Open ${name(c)}`,
    sub: c.sub,
    onPress: c.open,
  }));
}

/** The ⋯ menu of a row, and of the phone's detail screen (`detail`: without what its foot has). */
export function formMenu(
  confirmed: boolean,
  noun: string,
  a: FormActions,
  detail = false,
): ActionItem[] {
  return [
    // The phone's foot holds the PDF actions.
    ...(detail ? [] : pdfItems(a.pdfs)),
    ...(detail
      ? []
      : [
          confirmed
            ? {
                icon: LockOpen,
                label: 'Open it for changes',
                sub: 'The student can edit it while the form is open',
                onPress: a.toggle,
              }
            : {
                icon: Check,
                label: 'Confirm for the student',
                sub: 'The student can’t change it after this',
                onPress: a.toggle,
              },
        ]),
    { icon: Trash2, label: `Delete ${noun}`, danger: true, onPress: a.remove },
  ];
}

function Group({ section: [title, items] }: { section: DetailSection }) {
  const phone = useBreakpoint() === 'mobile';
  const shown = items.filter(([, v]) => v);
  return (
    <View className="gap-1">
      <Text weight="bold" accessibilityRole="header" className="text-[15px] leading-[22px]">
        {title}
      </Text>
      <View>
        {shown.map(([label, value], i) => (
          <View
            key={i}
            className={cn(
              'min-h-[34px] flex-row items-center gap-3 py-1.5',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <Text
              style={{ width: phone ? 116 : 132 }}
              className="shrink-0 text-[14px] leading-5 text-slate-500"
            >
              {label}
            </Text>
            <Text
              selectable
              weight="medium"
              style={{ flex: 1 }}
              className="min-w-0 text-[14px] leading-5"
            >
              {value}
            </Text>
          </View>
        ))}
        {shown.length ? null : (
          <Text className="text-[14px] leading-5 text-slate-500">Nothing filled in.</Text>
        )}
      </View>
    </View>
  );
}

/** Two groups side by side, 32px apart. */
function Pair({ children }: { children: ReactNode[] }) {
  return (
    <View className="flex-row gap-8">
      {[0, 1].map((i) => (
        <View key={i} style={{ flex: 1 }} className="min-w-0">
          {children[i] ?? null}
        </View>
      ))}
    </View>
  );
}

export function FormDetail({
  form,
  noun,
  onClose,
  actions,
  saving,
  opening,
  testID,
}: {
  /** null = closed. */
  form: FormDetailData | null;
  /** "form" or "registration". */
  noun: string;
  onClose: () => void;
  actions: FormActions;
  saving: boolean;
  /** The PDF is being fetched. */
  opening: boolean;
  testID: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  const insets = useSafeAreaInsets();
  // Keep the last form on screen while the dialog closes.
  const last = useRef(form);
  if (form) last.current = form;
  const f = form ?? last.current;
  if (!f) return null;

  const size = phone ? 'lg' : 'default';
  const pdf =
    actions.pdfs.length > 1 ? (
      <ActionMenu
        title="PDF"
        sub={f.name}
        items={pdfItems(actions.pdfs)}
        width={340}
        trigger={(open) => (
          <Button
            variant="outline"
            size={size}
            icon={ChevronDown}
            iconPosition="end"
            label={opening ? 'Opening…' : 'PDF'}
            onPress={open}
            disabled={opening}
            testID={`${testID}-pdf`}
          />
        )}
      />
    ) : (
      <Button
        variant="outline"
        size={size}
        icon={FileText}
        label={opening ? 'Opening…' : 'Open PDF'}
        onPress={() => actions.pdfs[0]?.open()}
        disabled={opening || !actions.pdfs.length}
        testID={`${testID}-pdf`}
      />
    );
  const main = f.confirmed ? (
    <Button
      variant="outline"
      size={size}
      icon={LockOpen}
      label={saving ? 'Saving…' : phone ? 'Open to edit' : 'Open it for changes'}
      onPress={actions.toggle}
      disabled={saving}
      testID={`${testID}-toggle`}
    />
  ) : (
    <Button
      size={size}
      icon={Check}
      label={saving ? 'Saving…' : phone ? 'Confirm' : 'Confirm for the student'}
      onPress={actions.toggle}
      disabled={saving}
      testID={`${testID}-toggle`}
    />
  );
  const head = (
    <View className="flex-row items-center gap-4">
      <FormPhoto photo={f.photo} width={80} />
      <View className="min-w-0 flex-1 gap-2">
        <ConfirmPill confirmed={f.confirmed} />
        {phone ? (
          <Text className="text-[14px] leading-5 text-slate-700">{f.phonePlace}</Text>
        ) : f.contact ? (
          <Text selectable className="text-[14px] leading-5 text-slate-700">
            {f.contact}
          </Text>
        ) : null}
      </View>
    </View>
  );
  const note = f.confirmed ? null : (
    <Note
      tone="warn"
      text={`The student saved this ${noun} but hasn’t pressed Confirm. They can still change it on the website.`}
    />
  );

  if (!phone) {
    const pairs: DetailSection[][] = [];
    for (let i = 0; i < f.sections.length; i += 2) pairs.push(f.sections.slice(i, i + 2));
    return (
      <FinanceDialog
        open={form !== null}
        onClose={onClose}
        width={760}
        testID={testID}
        title={f.name}
        sub={`${f.place}, saved ${f.saved}`}
        footerLeft={
          <DangerButton
            icon={Trash2}
            label="Delete"
            onPress={actions.remove}
            testID={`${testID}-delete`}
          />
        }
        footer={
          <>
            {pdf}
            {main}
          </>
        }
      >
        {head}
        {note}
        {pairs.map((pair, i) => (
          <Pair key={i}>
            {pair.map((s) => (
              <Group key={s[0]} section={s} />
            ))}
          </Pair>
        ))}
      </FinanceDialog>
    );
  }

  return (
    <AnimatedModal visible={form !== null} onRequestClose={onClose} variant="sheet" fullScreen>
      <View
        testID={testID}
        accessibilityViewIsModal
        style={{ flex: 1, paddingTop: insets.top }}
        className="bg-white"
      >
        <View className="h-14 flex-row items-center gap-0.5 border-b border-slate-200 pl-1 pr-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the list"
            testID={`${testID}-back`}
            onPress={onClose}
            className="h-11 w-11 items-center justify-center rounded-lg active:bg-slate-100"
          >
            <Icon icon={ChevronLeft} size={22} rawColor="#0f172a" />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text
              weight="semibold"
              accessibilityRole="header"
              numberOfLines={1}
              className="text-[17px] leading-[22px]"
            >
              {f.name}
            </Text>
            <Text numberOfLines={1} className="text-[12px] leading-4 text-slate-500">
              {`Saved ${f.saved}`}
            </Text>
          </View>
          <ActionMenu
            title={f.name}
            items={formMenu(f.confirmed, noun, actions, true)}
            trigger={(open) => (
              <IconButton
                icon={Ellipsis}
                size={44}
                label={`More actions for ${f.name}`}
                onPress={open}
                testID={`${testID}-more`}
              />
            )}
          />
        </View>
        <ScrollView
          style={{ flex: 1 }}
          className="bg-slate-50"
          contentContainerClassName="gap-4 p-4"
        >
          {head}
          {note}
          {f.sections.map((s) => (
            <Card key={s[0]} flush>
              <View className="px-4 py-3">
                <Group section={s} />
              </View>
            </Card>
          ))}
        </ScrollView>
        <View
          className="flex-row gap-2 border-t border-slate-200 bg-white px-4 pt-3"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View style={{ flex: 1 }}>{pdf}</View>
          <View style={{ flex: 1 }}>{main}</View>
        </View>
      </View>
    </AnimatedModal>
  );
}

/** Asks before a form is deleted, naming whose it is. */
export function DeleteFormDialog({
  form,
  noun,
  busy,
  onClose,
  onConfirm,
}: {
  form: Pick<FormDetailData, 'name' | 'phonePlace'> | null;
  noun: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const phone = useBreakpoint() === 'mobile';
  const size = phone ? 'lg' : 'default';
  return (
    <FinanceDialog
      open={form !== null}
      onClose={onClose}
      busy={busy}
      width={480}
      testID="confirm-dialog"
      title={`Delete ${form?.name ?? ''}’s ${noun}?`}
      sub={form?.phonePlace}
      footer={
        <>
          <Button
            variant="outline"
            size={size}
            label="Keep it"
            testID="confirm-dialog-cancel"
            disabled={busy}
            onPress={onClose}
          />
          <Button
            variant="destructive"
            size={size}
            icon={Trash2}
            label={busy ? 'Deleting…' : `Delete ${noun}`}
            testID="confirm-dialog-confirm"
            disabled={busy}
            onPress={onConfirm}
          />
        </>
      }
    >
      <Text className="text-[15px] leading-[22px] text-slate-700">
        {`The ${noun} and its photo are removed for good. This can’t be undone.`}
      </Text>
    </FinanceDialog>
  );
}
