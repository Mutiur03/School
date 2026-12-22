/** A student's marks: a list on phones, one table on wider screens. Never scrolls sideways. */
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { TableFoot, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { Card } from '@/features/overview/parts';
import { cn } from '@/lib/utils';
import { Box, FLEX, Section } from '../parts';
import { subLines, type MarkLine, type MarksTotal, type MarksView } from './model';

const num = 'text-[14px] leading-5';

function Grade({ grade }: { grade: string | null }) {
  if (!grade) return <Text className={cn(num, 'text-slate-500')}>–</Text>;
  const top = grade === 'A+';
  const fail = grade === 'F';
  return (
    <View
      accessible
      accessibilityLabel={`Grade ${grade}`}
      className={cn(
        'h-[26px] w-9 shrink-0 items-center justify-center rounded-[8px]',
        top ? 'bg-emerald-50' : fail ? 'bg-red-50' : 'bg-slate-100',
      )}
    >
      <Text
        weight="semibold"
        className={cn(
          'text-[14px] leading-[18px]',
          top ? 'text-emerald-800' : fail ? 'text-red-700' : 'text-slate-900',
        )}
      >
        {grade}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ phone */

function PhoneRow({ l, heads, first }: { l: MarkLine; heads: string[]; first: boolean }) {
  return (
    <View
      testID="mark-row"
      className={cn(
        'min-h-[62px] flex-row items-center gap-3 px-3.5 py-2.5',
        !first && 'border-t border-slate-100',
      )}
    >
      <View className="min-w-0 gap-0.5" style={FLEX}>
        <Text weight="semibold" className="text-[15px] leading-5">
          {l.subject}
        </Text>
        {subLines(l, heads).map((s) => (
          <Text key={s} tabular className="text-[13px] leading-[18px] text-slate-500">
            {s}
          </Text>
        ))}
      </View>
      <View className="shrink-0 flex-row items-baseline gap-[3px]">
        <Text weight="semibold" tabular className="text-[17px] leading-[22px]">
          {l.marks ?? '–'}
        </Text>
        {l.full ? (
          <Text tabular className="text-[13px] leading-[22px] text-slate-500">
            / {l.full}
          </Text>
        ) : null}
      </View>
      {l.grade ? <Grade grade={l.grade} /> : null}
    </View>
  );
}

function PhoneTotal({ t }: { t: MarksTotal }) {
  return (
    <View
      testID="marks-total"
      className="min-h-[54px] flex-row items-center gap-3 bg-slate-50 px-3.5 py-2"
    >
      <View className="min-w-0" style={FLEX}>
        <Text weight="semibold" className="text-[15px] leading-5">
          {t.label}
        </Text>
        {t.highest ? (
          <Text tabular className="text-[13px] leading-[18px] text-slate-500">
            Highest in class {t.highest}
          </Text>
        ) : null}
      </View>
      <Text weight="bold" tabular className="text-[17px] leading-[22px]">
        {t.full ? `${t.marks} / ${t.full}` : t.marks}
      </Text>
    </View>
  );
}

const phoneRows = (rows: MarkLine[], heads: string[]) =>
  rows.map((l, i) => <PhoneRow key={`${l.subject}-${i}`} l={l} heads={heads} first={i === 0} />);

/* ------------------------------------------------------------------ table */

const of = (m: { marks: string | null; full: string | null }) =>
  m.marks === null ? '–' : m.full ? `${m.marks} / ${m.full}` : m.marks;

function columns(v: MarksView): Col[] {
  const right = true;
  const graded = v.rows.some((r) => r.grade);
  if (!graded)
    return [
      { label: 'Subject', w: 70 },
      { label: 'Marks', w: 30, right },
    ];
  if (!v.parts.length)
    return [
      { label: 'Subject', w: 36 },
      { label: 'Marks', w: 18, right },
      { label: 'Grade', w: 12, right },
      { label: 'Grade point', w: 16, right },
      { label: 'Highest in class', w: 18, right },
    ];
  return [
    { label: 'Subject', w: 28 },
    ...v.parts.map((label) => ({ label, w: 10, right })),
    { label: 'Marks', w: 14, right },
    { label: 'Grade', w: 10, right },
    { label: 'GP', w: 8, right },
    { label: 'Highest', w: 11, right },
  ];
}

function Table({
  v,
  cols,
  rows,
  total,
}: {
  v: MarksView;
  cols: Col[];
  rows: MarkLine[];
  total: MarksTotal;
}) {
  const graded = cols.length > 2;
  const t = (s: string | null, strong?: boolean) => (
    <Text
      tabular
      weight={strong ? 'semibold' : 'regular'}
      className={cn(num, strong ? 'text-slate-900' : 'text-slate-700')}
    >
      {s ?? '–'}
    </Text>
  );
  const blank = v.parts.map(() => '');
  return (
    <View testID="marks-table">
      <TableHead cols={cols} />
      {rows.flatMap((l, i) => [
        <TableRow
          key={`${l.subject}-${i}`}
          testID="mark-row"
          cols={cols}
          height={48}
          cells={[
            <Text key="s" weight="semibold" className={num}>
              {l.subject}
            </Text>,
            ...(l.papers.length ? blank : l.parts.map((p) => t(p))),
            t(of(l), true),
            ...(graded
              ? [<Grade key="g" grade={l.grade} />, t(l.gp), l.papers.length ? '' : t(l.highest)]
              : []),
          ]}
        />,
        ...l.papers.map((p, j) => (
          <TableRow
            key={`${l.subject}-${i}-${j}`}
            cols={cols}
            height={48}
            cells={[
              <Text key="s" className={cn(num, 'pl-4 text-slate-500')}>
                {p.subject}
              </Text>,
              ...p.parts.map((x) => t(x)),
              t(of(p)),
              '',
              '',
              t(p.highest),
            ]}
          />
        )),
      ])}
      <TableFoot
        testID="marks-total"
        cols={cols}
        cells={[
          total.label,
          ...total.parts.map((p) => (p ? t(p, true) : '')),
          t(of(total), true),
          ...(graded ? ['', '', total.highest ? t(total.highest, true) : ''] : []),
        ]}
      />
    </View>
  );
}

export function Marks({ v, wide }: { v: MarksView; wide: boolean }) {
  const first = v.total ?? v.grand;
  if (!wide)
    return (
      <>
        <Card>
          {phoneRows(v.rows, v.parts)}
          <PhoneTotal t={first} />
        </Card>
        {v.continuous.length ? (
          <Section title="Continuous assessment" wide={false}>
            {phoneRows(v.continuous, v.parts)}
            <PhoneTotal t={v.grand} />
          </Section>
        ) : null}
      </>
    );
  const cols = columns(v);
  return (
    <>
      <Card>
        <Table v={v} cols={cols} rows={v.rows} total={first} />
      </Card>
      {v.continuous.length ? (
        <Box title="Continuous assessment" wide>
          <Table v={v} cols={cols} rows={v.continuous} total={v.grand} />
        </Box>
      ) : null}
    </>
  );
}
