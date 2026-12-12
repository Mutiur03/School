/** Student notices: school-wide ones plus those for the student's class (GET /api/notices). */
import { NoticesScreen } from '@/features/notices/NoticesScreen';
import { useNotices } from '@/features/student/hooks';

export default function StudentNotices() {
  return <NoticesScreen role="student" query={useNotices()} />;
}
