/**
 * Staff (mockup "Staff list"). Phones (`PhoneStaff`): search, a designation filter, All / No photo
 * chips, the list grouped by designation with a Call button on each row, the person in a sheet
 * and an Add staff button. Tablets (`WideStaff`, 768–1023px): grouped rows and a dialog. Laptops
 * (1024px and up): a table, and from 1280px the person in a side panel.
 * Live data: GET/POST/PATCH/DELETE /api/staff, photo via presigned upload + PUT/DELETE
 * /api/staff/:id/image (admin only; the server re-checks the key belongs to this school).
 */
import { useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useMemo, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { UserMinus } from '@/components/ui/icons';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { Confirm } from '@/features/students/popups/ConfirmPopups';
import { IconTile } from '@/features/students/popups/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { isApiError, type StaffRow } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { PhoneStaff } from './list/PhoneStaff';
import type { StaffActionId } from './list/parts';
import type { StaffListState, StaffView } from './list/view';
import { WideStaff } from './list/WideStaff';
import {
  designationChoices,
  phoneLabel,
  staffDesignationCounts,
  staffListItems,
  staffNoMatch,
  staffShowCounts,
  staffSubtitle,
  visibleStaff,
  type StaffShow,
} from './model';
import { STAFF_EMAIL_IN_USE, StaffFormDialog, type StaffFormResult } from './StaffFormDialog';

export function StaffScreen() {
  const { staff } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const mobile = useBreakpoint() === 'mobile';
  const [query, setQuery] = usePageState('query', '');
  const [show, setShow] = usePageState<StaffShow>('show', 'all');
  const [designations, setDesignations] = usePageState<string[]>('designations', []);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [form, setForm] = useState<{ editing: StaffRow | null } | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<StaffRow | null>(null);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'staff'),
    queryFn: ({ signal }) => staff.list(signal),
    staleTime: 30_000,
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const list = useMemo(
    () => visibleStaff(all, { search: query, designations, show }),
    [all, query, designations, show],
  );
  const { items, headerIndices } = useMemo(() => staffListItems(list), [list]);
  const narrowed = Boolean(query.trim() || designations.length || show !== 'all');
  const viewing = all.find((s) => s.id === viewingId) ?? null;

  const state: StaffListState = q.isPending
    ? 'loading'
    : q.isError && !q.data
      ? 'error'
      : !all.length
        ? 'empty'
        : !list.length
          ? 'nomatch'
          : 'list';

  const save = useAdminMutation({
    mutationFn: async (r: StaffFormResult & { id: number | null }) => {
      const id = r.id ?? (await staff.create(r.input))?.id ?? null;
      if (r.id) await staff.update(r.id, r.input);
      if (id && r.id && r.photo === null) await staff.removeImage(id);
      if (id && r.photo && r.photo !== 'keep') await staff.uploadImage(id, r.photo);
      return id;
    },
    invalidate: [['staff']],
    success: () => (form?.editing ? 'Staff details saved.' : 'Staff member added.'),
    failure: form?.editing ? 'Couldn’t save the changes.' : 'Couldn’t add the staff member.',
    onSuccess: (id) => {
      setForm(null);
      if (id) setViewingId(id);
    },
    onError: (e) => {
      if (isApiError(e) && e.status === 409) setEmailError(STAFF_EMAIL_IN_USE);
    },
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => staff.remove(id),
    invalidate: [['staff']],
    success: 'Staff member removed.',
    failure: 'Couldn’t remove the staff member.',
    onSuccess: () => {
      setRemoving(null);
      setViewingId(null);
    },
  });

  const openForm = (editing: StaffRow | null) => {
    setEmailError(null);
    setForm({ editing });
  };
  const copyPhone = async (s: StaffRow) => {
    const text = phoneLabel(s.phone);
    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(text);
        toast.success('Phone number copied');
      } catch {
        toast.error('Couldn’t copy the phone number');
      }
    } else await Share.share({ message: text }).catch(() => undefined);
  };
  const onAction = (id: StaffActionId, s: StaffRow) => {
    if (id === 'edit' || id === 'photo') openForm(s);
    else if (id === 'copy') void copyPhone(s);
    else setRemoving(s);
  };

  const v: StaffView = {
    query,
    setQuery,
    clearSearch: () => setQuery(''),
    show,
    setShow,
    counts: staffShowCounts(all),
    designations,
    setDesignations,
    designationCounts: staffDesignationCounts(all),
    showAll: () => {
      setQuery('');
      setShow('all');
      setDesignations([]);
    },
    narrowed,
    list,
    items,
    headerIndices,
    subtitle: state === 'loading' ? 'Loading…' : staffSubtitle(all, list.length, narrowed),
    state,
    noMatch: staffNoMatch(query),
    retry: () => void q.refetch(),
    refresh: () => void q.refetch(),
    refreshing: q.isRefetching,
    viewing,
    open: (s) => setViewingId(s.id),
    close: () => setViewingId(null),
    onAdd: () => openForm(null),
    onAction,
  };

  return (
    <View className="flex-1">
      {mobile ? <PhoneStaff v={v} /> : <WideStaff v={v} />}
      <StaffFormDialog
        open={form !== null}
        editing={form?.editing ?? null}
        choices={designationChoices(all)}
        busy={save.isPending}
        emailError={emailError}
        onClose={() => setForm(null)}
        onSubmit={(r) => {
          setEmailError(null);
          save.mutate({ ...r, id: form?.editing?.id ?? null });
        }}
      />
      <Confirm
        open={removing !== null}
        onClose={() => setRemoving(null)}
        busy={remove.isPending}
        tile={<IconTile icon={UserMinus} tone="red" />}
        title={`Remove ${removing?.name ?? 'this staff member'}?`}
        description="They’ll be taken off the staff list and the school website. Their photo is deleted too. This can’t be undone."
        primary={remove.isPending ? 'Removing…' : 'Remove'}
        onPrimary={() => removing && remove.mutate(removing.id)}
        danger
        testID="staff-remove"
      />
    </View>
  );
}
