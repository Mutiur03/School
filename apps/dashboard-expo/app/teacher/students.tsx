import { useLocalSearchParams } from 'expo-router';
import { useClassScope } from '@/features/teacher/useClassScope';
import { StudentsScreen } from '@/features/students/StudentsScreen';

/** View only, opening on the teacher's own class (or the one in `?cls=8&section=A`). */
export default function TeacherStudentsRoute() {
  const { cls, section } = useLocalSearchParams<{ cls?: string; section?: string }>();
  const scope = useClassScope();
  const mine = scope?.list(new Date().getFullYear()) ?? [];
  const asked = mine.find((c) => String(c.cls) === cls && c.section === (section ?? ''));
  return <StudentsScreen readOnly mine={mine} openOn={asked ?? mine[0]} />;
}
