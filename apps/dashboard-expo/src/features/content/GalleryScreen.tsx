/**
 * Gallery, replicating dashboard/src/pages/Admin/{Gallery,GalleryModeration}.tsx in one screen
 * with three modes:
 * - approved (/gallery/upload): albums by event / category, upload (admin uploads are approved),
 *   edit caption / album / image, set album thumbnail, reject;
 * - pending (/gallery/pending): approve or reject student uploads;
 * - rejected (/gallery/rejected): approve again or delete for good.
 * Albums fold, select-all per album, a bulk bar and a photo viewer with previous / next.
 * Live data: /api/gallery/* (src/lib/api/gallery.ts), events from /api/events.
 */
import { uploadLabel, useUploadPercent } from '@/hooks/useUploadPercent';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { ActionBar } from '@/components/ui/ActionBar';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { FilePicker, PickFilesButton } from '@/components/ui/FilePicker';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Pencil,
  Trash2,
  XCircle,
  XIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { usePreview } from '@/components/ui/PhotoField';
import { cn } from '@/lib/utils';
import { SectionCard } from '@/components/ui/SectionCard';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { fileUrl } from '@/features/student/components';
import {
  EVENTS_CATEGORY_ID,
  imageFileError,
  placementError,
  uploader,
  type GalleryGroup,
  type GalleryImage,
  type GalleryPlacement,
  type GalleryStatus,
  type PickedFile,
} from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { dateTimeOf, gallerySummary, keepExisting, toggleAll, wrapIndex } from './model';

const TITLES: Record<GalleryStatus, string> = {
  approved: 'Gallery',
  pending: 'Pending photos',
  rejected: 'Rejected photos',
};

interface EditForm extends GalleryPlacement {
  /** null = upload new photos. */
  image: GalleryImage | null;
  caption: string;
  files: PickedFile[];
  replace: PickedFile | null;
}

type Confirm = {
  title: string;
  message: string;
  label: string;
  ids: number[];
  kind: 'reject' | 'delete';
};

function TileAction({
  icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      className="h-7 w-7 items-center justify-center rounded-md bg-white/95 active:opacity-70"
    >
      <Icon icon={icon} size={14} />
    </Pressable>
  );
}

/** Picked photo as a small square with a remove button. */
function UploadThumb({ file, onRemove }: { file: PickedFile; onRemove: () => void }) {
  const src = usePreview(file);
  return (
    <View className="bg-muted border-border h-20 w-20 overflow-hidden rounded-lg border">
      {src ? <Image source={{ uri: src }} className="h-full w-full" resizeMode="cover" /> : null}
      <View className="absolute right-1 top-1">
        <TileAction icon={XIcon} label={`Remove ${file.name}`} onPress={onRemove} />
      </View>
    </View>
  );
}

export function GalleryScreen({ mode }: { mode: GalleryStatus }) {
  const pct = useUploadPercent();
  const { gallery, events } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [viewer, setViewer] = useState<{ group: string; index: number } | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'gallery', mode),
    queryFn: ({ signal }) => gallery.list(mode, signal),
  });
  const groups = useMemo(() => q.data ?? [], [q.data]);
  useEffect(() => setSelected((s) => keepExisting(s, groups)), [groups]);
  const categories = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'gallery', 'categories'),
    queryFn: ({ signal }) => gallery.categories(signal),
    enabled: mode === 'approved',
  });
  const eventList = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'events'),
    queryFn: ({ signal }) => events.list(signal),
    enabled: mode === 'approved',
  });

  const done = (ids: readonly number[]) => {
    setSelected((s) => new Set([...s].filter((id) => !ids.includes(id))));
    setConfirm(null);
    setViewer(null);
  };
  const approve = useAdminMutation({
    mutationFn: async (ids: number[]) => {
      await gallery.approve(ids);
      return ids;
    },
    invalidate: [['gallery']],
    success: (ids) => `Approved ${plural(ids.length, 'photo')}`,
    failure: 'Failed to approve photos',
    onSuccess: done,
  });
  const reject = useAdminMutation({
    mutationFn: async (ids: number[]) => {
      await gallery.reject(ids);
      return ids;
    },
    invalidate: [['gallery']],
    success: (ids) => `Rejected ${plural(ids.length, 'photo')}`,
    failure: 'Failed to reject photos',
    onSuccess: done,
  });
  const remove = useAdminMutation({
    mutationFn: async (ids: number[]) => {
      await gallery.remove(ids);
      return ids;
    },
    invalidate: [['gallery']],
    success: (ids) => `Deleted ${plural(ids.length, 'photo')}`,
    failure: 'Failed to delete photos',
    onSuccess: done,
  });
  const thumb = useAdminMutation({
    mutationFn: (v: { group: GalleryGroup; id: number }) => gallery.setThumbnail(v.group, v.id),
    invalidate: [['gallery']],
    success: 'Thumbnail changed',
    failure: 'Failed to change thumbnail',
  });
  const save = useAdminMutation({
    mutationFn: async (f: EditForm) => {
      if (f.image) {
        await gallery.update(f.image.id, f.caption, f, f.replace);
        return 0;
      }
      return gallery.upload(f.files, f.caption, f);
    },
    invalidate: [['gallery']],
    success: (n) => (n ? `Uploaded ${plural(n, 'photo')}` : 'Photo updated'),
    failure: form?.image ? 'Failed to update photo' : 'Failed to upload photos',
    onSuccess: () => setForm(null),
  });
  const busy = approve.isPending || reject.isPending || remove.isPending;

  const askReject = (ids: number[]) =>
    mode === 'pending' && ids.length === 1
      ? reject.mutate(ids)
      : setConfirm({
          kind: 'reject',
          ids,
          label: 'Reject',
          title: 'Reject photos?',
          message:
            mode === 'approved'
              ? `Reject ${plural(ids.length, 'photo')}? ${ids.length === 1 ? 'It moves' : 'They move'} to Rejected, where you can approve or delete ${ids.length === 1 ? 'it' : 'them'}.`
              : `Reject ${plural(ids.length, 'photo')}? They move to Rejected.`,
        });
  const askDelete = (ids: number[]) =>
    setConfirm({
      kind: 'delete',
      ids,
      label: 'Delete',
      title: 'Delete photos?',
      message: `Permanently delete ${plural(ids.length, 'photo')}? This can't be undone.`,
    });

  const openUpload = () =>
    setForm({ image: null, caption: '', eventId: '', categoryId: '', files: [], replace: null });
  const openEdit = (img: GalleryImage) =>
    setForm({
      image: img,
      caption: img.caption,
      eventId: img.eventId ? String(img.eventId) : '',
      categoryId: img.categoryId ? String(img.categoryId) : '',
      files: [],
      replace: null,
    });
  const addFiles = (picked: PickedFile[]) => {
    if (!form) return;
    const ok: PickedFile[] = [];
    for (const f of picked) {
      const err = imageFileError(f);
      if (err) toast.error(err);
      else ok.push(f);
    }
    setForm({ ...form, files: [...form.files, ...ok] });
  };
  const submit = () => {
    if (!form) return;
    if (!form.image && form.files.length === 0) {
      toast.error('Please select at least one image');
      return;
    }
    const err = placementError(form);
    if (err) {
      toast.error(err);
      return;
    }
    save.mutate(form);
  };

  const viewerGroup = viewer ? groups.find((g) => g.id === viewer.group) : undefined;
  const viewerIndex =
    viewerGroup && viewer ? Math.min(viewer.index, viewerGroup.images.length - 1) : -1;
  const current = viewerGroup && viewerIndex >= 0 ? viewerGroup.images[viewerIndex]! : null;
  const viewerLength = viewerGroup?.images.length ?? 0;
  const stepViewer = (delta: number) =>
    viewerGroup &&
    setViewer({ group: viewerGroup.id, index: wrapIndex(viewerIndex, delta, viewerLength) });
  // Web: arrow keys step through the photos, like the web viewer.
  useEffect(() => {
    if (Platform.OS !== 'web' || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') stepViewer(-1);
      if (e.key === 'ArrowRight') stepViewer(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, viewerLength, viewerIndex]);
  const ids = [...selected];
  const allFolded = groups.length > 0 && groups.every((g) => folded[g.id]);

  const bulk = ids.length ? (
    <ActionBar
      label={`${plural(ids.length, 'photo')} selected`}
      onClear={() => setSelected(new Set())}
      clearLabel="Clear selection"
      testID="gallery-bulk"
    >
      {mode !== 'approved' ? (
        <Button
          size="sm"
          icon={Check}
          label="Approve"
          onPress={() => approve.mutate(ids)}
          disabled={busy}
        />
      ) : null}
      {mode !== 'rejected' ? (
        <Button
          size="sm"
          variant="outline"
          icon={XCircle}
          label="Reject"
          onPress={() => askReject(ids)}
          disabled={busy}
        />
      ) : (
        <Button
          size="sm"
          variant="destructive"
          icon={Trash2}
          label="Delete"
          onPress={() => askDelete(ids)}
          disabled={busy}
        />
      )}
    </ActionBar>
  ) : null;

  return (
    <PageLayout
      title={TITLES[mode]}
      description={q.isPending ? 'Loading…' : gallerySummary(groups, mode)}
      actions={
        <View className="flex-row gap-2">
          {groups.length ? (
            <Button
              variant="outline"
              label={allFolded ? 'Expand all' : 'Collapse all'}
              onPress={() =>
                setFolded(allFolded ? {} : Object.fromEntries(groups.map((g) => [g.id, true])))
              }
            />
          ) : null}
          {mode === 'approved' ? (
            <Button
              icon={ImageIcon}
              label="Upload photos"
              onPress={openUpload}
              testID="gallery-upload"
            />
          ) : null}
        </View>
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={bulk}
    >
      {q.isError ? (
        <ErrorState
          title="Couldn't load the gallery"
          message={q.error.message}
          onRetry={() => void q.refetch()}
        />
      ) : q.isPending ? (
        <Skeleton height={240} />
      ) : groups.length === 0 ? (
        <EmptyState
          message={
            mode === 'approved'
              ? 'No photos yet.'
              : mode === 'pending'
                ? 'No photos waiting for review.'
                : 'No rejected photos.'
          }
          action={
            mode === 'approved' ? (
              <Button icon={ImageIcon} label="Upload photos" onPress={openUpload} />
            ) : undefined
          }
        />
      ) : (
        groups.map((g) => {
          const gIds = g.images.map((i) => i.id);
          const allOn = gIds.every((id) => selected.has(id));
          return (
            <SectionCard key={g.id} testID={`album-${g.id}`}>
              <View className="gap-3">
                <View className="flex-row flex-wrap items-center gap-3">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${folded[g.id] ? 'Expand' : 'Collapse'} ${g.title}`}
                    onPress={() => setFolded((f) => ({ ...f, [g.id]: !f[g.id] }))}
                    className="min-w-0 flex-1 flex-row items-center gap-2"
                  >
                    <View style={{ transform: [{ rotate: folded[g.id] ? '-90deg' : '0deg' }] }}>
                      <Icon icon={ChevronDown} size={18} color="mutedForeground" />
                    </View>
                    <View className="min-w-0 shrink">
                      <Text weight="semibold" numberOfLines={1}>
                        {g.title}
                      </Text>
                      <Text size="xs" color="mutedForeground" numberOfLines={1}>
                        {`${g.kind === 'event' ? 'Event' : 'Category'} · ${plural(g.images.length, 'photo')}`}
                        {gIds.some((id) => selected.has(id))
                          ? ` · ${gIds.filter((id) => selected.has(id)).length} selected`
                          : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <Checkbox
                    checked={allOn}
                    onChange={() => setSelected((s) => toggleAll(s, gIds))}
                    label="Select all"
                    accessibilityLabel={`Select all photos in ${g.title}`}
                  />
                </View>
                {folded[g.id] ? null : (
                  <View className="flex-row flex-wrap gap-2">
                    {g.images.map((img, index) => {
                      const on = selected.has(img.id);
                      return (
                        <View
                          key={img.id}
                          className="group aspect-square w-[48.5%] md:w-[24%] xl:w-[15.8%]"
                        >
                          <Pressable
                            accessibilityRole="imagebutton"
                            accessibilityLabel={img.caption || `Photo ${index + 1} in ${g.title}`}
                            onPress={() => setViewer({ group: g.id, index })}
                            className={cn(
                              'bg-muted h-full w-full overflow-hidden rounded-xl border-2',
                              on ? 'border-primary' : 'border-transparent',
                            )}
                          >
                            <Image
                              source={{ uri: fileUrl(img.key) ?? undefined }}
                              className={cn('h-full w-full', on && 'opacity-80')}
                              resizeMode="cover"
                            />
                            <View className="absolute inset-x-0 bottom-0 bg-black/50 px-2 pb-1.5 pt-3">
                              <Text
                                size="xs"
                                weight="medium"
                                numberOfLines={1}
                                className="text-white"
                              >
                                {mode === 'approved'
                                  ? img.caption || img.studentName || uploader(img)
                                  : uploader(img)}
                              </Text>
                              <Text size="xs" numberOfLines={1} className="text-white/75">
                                {dateTimeOf(img.createdAt)}
                              </Text>
                            </View>
                          </Pressable>
                          {/* Desktop: actions appear on hover or keyboard focus; touch keeps them visible. */}
                          <View
                            className={cn(
                              'absolute right-1.5 top-1.5 gap-1.5',
                              Platform.OS === 'web' &&
                                'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
                            )}
                          >
                            {mode === 'approved' ? (
                              <TileAction
                                icon={Pencil}
                                label={`Edit photo ${index + 1} in ${g.title}`}
                                onPress={() => openEdit(img)}
                              />
                            ) : (
                              <TileAction
                                icon={Check}
                                label={`Approve photo ${index + 1} in ${g.title}`}
                                onPress={() => approve.mutate([img.id])}
                              />
                            )}
                            <TileAction
                              icon={mode === 'rejected' ? Trash2 : XCircle}
                              label={`${mode === 'rejected' ? 'Delete' : 'Reject'} photo ${index + 1} in ${g.title}`}
                              onPress={() =>
                                mode === 'rejected' ? askDelete([img.id]) : askReject([img.id])
                              }
                            />
                          </View>
                          <View
                            className={cn(
                              'absolute left-1.5 top-1.5 rounded-md bg-white/95',
                              Platform.OS === 'web' &&
                                !on &&
                                !selected.size &&
                                'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
                            )}
                          >
                            <Checkbox
                              checked={on}
                              onChange={() =>
                                setSelected((s) => {
                                  const n = new Set(s);
                                  if (n.has(img.id)) n.delete(img.id);
                                  else n.add(img.id);
                                  return n;
                                })
                              }
                              label=""
                              accessibilityLabel={`Select photo ${index + 1} in ${g.title}`}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </SectionCard>
          );
        })
      )}

      <Dialog
        open={current !== null}
        onClose={() => setViewer(null)}
        title={viewerGroup?.title ?? 'Photo'}
        description={
          current && viewerGroup
            ? `${viewerIndex + 1} of ${viewerGroup.images.length} · ${uploader(current)} · ${dateTimeOf(current.createdAt)}`
            : undefined
        }
        size="xl"
        footerLayout="row"
        testID="gallery-viewer"
        footer={
          current && viewerGroup ? (
            <>
              <View className="mr-auto flex-row gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  icon={ChevronLeft}
                  accessibilityLabel="Previous photo"
                  disabled={viewerLength < 2}
                  onPress={() => stepViewer(-1)}
                />
                <Button
                  variant="outline"
                  size="icon"
                  icon={ChevronRight}
                  accessibilityLabel="Next photo"
                  disabled={viewerLength < 2}
                  onPress={() => stepViewer(1)}
                />
              </View>
              {mode === 'approved' ? (
                <>
                  <Button
                    variant="outline"
                    label={thumb.isPending ? 'Saving…' : 'Set as thumbnail'}
                    disabled={thumb.isPending || viewerGroup.refId == null}
                    onPress={() => thumb.mutate({ group: viewerGroup, id: current.id })}
                  />
                  <Button
                    variant="outline"
                    icon={Pencil}
                    label="Edit"
                    onPress={() => {
                      setViewer(null);
                      openEdit(current);
                    }}
                  />
                </>
              ) : (
                <Button
                  icon={Check}
                  label="Approve"
                  disabled={busy}
                  onPress={() => approve.mutate([current.id])}
                />
              )}
              {mode === 'rejected' ? (
                <Button
                  variant="destructive"
                  icon={Trash2}
                  label="Delete"
                  disabled={busy}
                  onPress={() => askDelete([current.id])}
                />
              ) : (
                <Button
                  variant="outline"
                  icon={XCircle}
                  label="Reject"
                  disabled={busy}
                  onPress={() => askReject([current.id])}
                />
              )}
            </>
          ) : null
        }
      >
        {current ? (
          <>
            <View className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-neutral-900">
              <Image
                source={{ uri: fileUrl(current.key) ?? undefined }}
                className="h-full w-full"
                resizeMode="contain"
              />
            </View>
            <Text size="sm" color={current.caption ? undefined : 'mutedForeground'}>
              {current.caption || 'No caption'}
            </Text>
            <Text size="xs" color="mutedForeground">
              {[
                current.category ?? viewerGroup?.title,
                current.studentName
                  ? `${current.studentName}${current.studentBatch ? ` (${current.studentBatch})` : ''}`
                  : null,
                dateTimeOf(current.createdAt),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </>
        ) : null}
      </Dialog>

      <Dialog
        open={form !== null}
        onClose={() => (save.isPending ? undefined : setForm(null))}
        title={form?.image ? 'Edit photo' : 'Upload photos'}
        testID="gallery-form"
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              onPress={() => setForm(null)}
              disabled={save.isPending}
            />
            <Button
              label={
                save.isPending
                  ? uploadLabel(pct, 'Saving…')
                  : form?.image
                    ? 'Save changes'
                    : `Upload${form?.files.length ? ` ${plural(form.files.length, 'photo')}` : ''}`
              }
              onPress={submit}
              disabled={save.isPending}
              testID="gallery-submit"
            />
          </>
        }
      >
        {form ? (
          <>
            {form.image ? (
              <Field label="Photo" hint="Optional: pick a new image to replace it.">
                <FilePicker
                  label="Photo"
                  accept="image/*"
                  value={form.replace}
                  onChange={(f) => {
                    const err = f ? imageFileError(f) : null;
                    if (err) toast.error(err);
                    else setForm({ ...form, replace: f });
                  }}
                  currentLabel="Current photo"
                />
              </Field>
            ) : (
              <Field label="Photos" required hint="Images up to 5 MB each.">
                <View className="gap-2">
                  {form.files.length ? (
                    <View className="flex-row flex-wrap gap-2">
                      {form.files.map((f, i) => (
                        <UploadThumb
                          key={`${f.name}-${i}`}
                          file={f}
                          onRemove={() =>
                            setForm({ ...form, files: form.files.filter((_, j) => j !== i) })
                          }
                        />
                      ))}
                    </View>
                  ) : null}
                  <View className="self-start">
                    <PickFilesButton
                      accept="image/*"
                      multiple
                      variant="outline"
                      label="Choose images"
                      onPick={addFiles}
                      testID="gallery-pick"
                    />
                  </View>
                </View>
              </Field>
            )}
            <Field label="Caption (optional)">
              <Input
                value={form.caption}
                onChangeText={(caption) => setForm({ ...form, caption })}
                placeholder="Enter caption"
                accessibilityLabel="Caption"
              />
            </Field>
            <Field label="Event (optional)">
              <Select
                label="Event"
                value={form.eventId}
                options={[
                  { value: '', label: 'No event' },
                  ...(eventList.data ?? []).map((e) => ({ value: String(e.id), label: e.title })),
                ]}
                onChange={(eventId) =>
                  setForm({
                    ...form,
                    eventId,
                    categoryId: eventId
                      ? EVENTS_CATEGORY_ID
                      : form.categoryId === EVENTS_CATEGORY_ID
                        ? ''
                        : form.categoryId,
                  })
                }
              />
            </Field>
            <Field label="Category" required={!form.eventId}>
              <Select
                label="Category"
                value={form.categoryId || null}
                placeholder="Select a category"
                disabled={!!form.eventId}
                options={(categories.data ?? []).map((c) => ({
                  value: String(c.id),
                  label: c.name,
                }))}
                onChange={(categoryId) =>
                  setForm({
                    ...form,
                    categoryId,
                    eventId: categoryId === EVENTS_CATEGORY_ID ? form.eventId : '',
                  })
                }
              />
            </Field>
          </>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel={confirm?.label ?? 'Confirm'}
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() =>
          confirm &&
          (confirm.kind === 'reject' ? reject.mutate(confirm.ids) : remove.mutate(confirm.ids))
        }
      />
    </PageLayout>
  );
}
