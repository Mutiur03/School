import { notFound } from 'next/navigation';
import { fetchSchoolConfig } from '@/queries/school.queries';
import { REGISTRATION_CLASS, type FormKind } from './formConfigs';

/** 404 when the school does not teach the program's class (the server rejects it too). */
export default async function RegistrationClassGate({
  kind,
  children,
}: {
  kind: FormKind;
  children: React.ReactNode;
}) {
  const { classes } = await fetchSchoolConfig();
  if (!classes.some((c) => c.class === REGISTRATION_CLASS[kind])) notFound();
  return children;
}
