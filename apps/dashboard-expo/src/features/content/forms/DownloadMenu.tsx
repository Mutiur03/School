/** Download button of a list: the Excel sheet or the photos, each saying exactly what is in it. */
import { Button } from '@/components/ui/Button';
import { Camera, Download, FileSpreadsheet } from '@/components/ui/icons';
import { ActionMenu, IconButton } from './parts';

interface Choice {
  sub: string;
  onPress: () => void;
}

export function DownloadMenu({
  sheet,
  photos,
  disabled,
  busy,
  iconOnly,
  testID,
}: {
  sheet: Choice;
  photos: Choice;
  disabled: boolean;
  /** One is being made: the button says so and waits. */
  busy: boolean;
  /** Narrow screens. */
  iconOnly: boolean;
  testID: string;
}) {
  return (
    <ActionMenu
      title="Download"
      width={340}
      testID={`${testID}-download-menu`}
      items={[
        {
          icon: FileSpreadsheet,
          label: 'Excel sheet',
          testID: `${testID}-export-sheet`,
          ...sheet,
        },
        { icon: Camera, label: 'Photos (zip)', testID: `${testID}-export-photos`, ...photos },
      ]}
      trigger={(open) =>
        iconOnly ? (
          <IconButton
            outlined
            icon={Download}
            size={44}
            label={busy ? 'Preparing the download' : 'Download'}
            disabled={disabled || busy}
            onPress={open}
            testID={`${testID}-download`}
          />
        ) : (
          <Button
            variant="outline"
            icon={Download}
            label={busy ? 'Preparing…' : 'Download'}
            disabled={disabled || busy}
            onPress={open}
            testID={`${testID}-download`}
          />
        )
      }
    />
  );
}
