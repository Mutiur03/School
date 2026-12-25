import Link from '@/components/Link';
import AcademicYearSelect from './AcademicYearSelect';
import { classFromLabel, classLabel } from '@school/shared-schemas';
import { admissionClasses, getAdmissionData } from '@/queries/admission.queries';
import { fetchSchoolConfig } from '@/queries/school.queries';
import {
  AdmissionResult,
  getAdmissionResults,
  getAvailableAdmissionYears,
  getCurrentAdmissionYear,
  getSelectedAdmissionYear,
} from '@/queries/admission-results.queries';

interface AdmissionResultsPageProps {
  searchParams?: Promise<{
    year?: string;
  }>;
}

export const metadata = {
  title: 'Admission Results',
  description: 'Admission merit lists and waiting lists for every class.',
};

const hasAnyList = (result: AdmissionResult) => {
  return Boolean(result.merit_list || result.waiting_list_1 || result.waiting_list_2);
};

const getAvailableListsCount = (result: AdmissionResult) => {
  let count = 0;
  if (result.merit_list) count++;
  if (result.waiting_list_1) count++;
  if (result.waiting_list_2) count++;
  return count;
};

async function AdmissionResultList({ searchParams }: AdmissionResultsPageProps) {
  const resolvedSearchParams = await searchParams;
  const [currentAdmissionYear, results, admission, { classes: schoolClasses }] = await Promise.all([
    getCurrentAdmissionYear(),
    getAdmissionResults(),
    getAdmissionData(),
    fetchSchoolConfig(),
  ]);
  const admissionYear = getSelectedAdmissionYear(resolvedSearchParams?.year, currentAdmissionYear);
  const availableYears = getAvailableAdmissionYears(currentAdmissionYear);
  const yearResults = results.filter((result) => result.admission_year === admissionYear);
  // Admitted classes, plus any class that has a result this year (class_list may have changed since).
  const classes = [
    ...new Set([
      ...admissionClasses(admission),
      ...yearResults.map((r) => classFromLabel(r.class_name)),
    ]),
  ]
    .filter((c): c is number => c !== null)
    .sort((a, b) => a - b);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-8">
        <div className="mb-6 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="mb-3 text-4xl font-bold text-gray-800">Admission Results</h1>
            <p className="text-lg text-gray-600">
              View admission results for Academic Year {admissionYear}
            </p>
          </div>
          <AcademicYearSelect years={availableYears} selectedYear={admissionYear} />
        </div>
      </div>

      {yearResults.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-12 text-center shadow-sm">
          <svg
            className="mx-auto mb-4 h-16 w-16 text-gray-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
          </svg>
          <h3 className="mb-2 text-xl font-semibold text-gray-700">No Results Published Yet</h3>
          <p className="text-gray-500">
            Admission results for {admissionYear} have not been published yet. Please check back
            later.
          </p>
        </div>
      )}

      {yearResults.length > 0 && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {classes.map((classNum) => {
            const result = yearResults.find((r) => classFromLabel(r.class_name) === classNum);
            const isAvailable = Boolean(result && hasAnyList(result));

            return (
              <div
                key={classNum}
                className={`overflow-hidden rounded-lg border bg-white shadow-md transition-all ${
                  isAvailable ? 'border-blue-200 hover:shadow-xl' : 'border-gray-200 opacity-75'
                }`}
              >
                <div
                  className={`p-6 ${
                    isAvailable ? 'bg-linear-to-r from-blue-600 to-blue-700' : 'bg-gray-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2
                        className={`text-2xl font-bold ${
                          isAvailable ? 'text-white' : 'text-gray-700'
                        }`}
                      >
                        {classLabel(classNum)}
                      </h2>
                      <p
                        className={`mt-1 text-sm ${
                          isAvailable ? 'text-blue-100' : 'text-gray-500'
                        }`}
                      >
                        Admission {admissionYear}
                      </p>
                    </div>
                    <div
                      className={`text-3xl font-bold ${
                        isAvailable ? 'text-white' : 'text-gray-400'
                      }`}
                    >
                      {classNum}
                    </div>
                  </div>
                </div>

                <div className="p-6">
                  {isAvailable && result ? (
                    <>
                      <div className="mb-4">
                        <div className="mb-2 flex items-center gap-2 text-green-600">
                          <svg
                            className="h-5 w-5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                            <polyline points="22 4 12 14.01 9 11.01"></polyline>
                          </svg>
                          <span className="font-semibold">Result Published</span>
                        </div>
                        <p className="text-xl font-bold text-gray-600">
                          {getAvailableListsCount(result)} list(s) available
                        </p>
                      </div>

                      <Link
                        href={`/admission/result/${classNum}?year=${admissionYear}`}
                        className="text-white! block w-full rounded-md bg-blue-600 px-4 py-3 text-center font-medium transition-colors hover:bg-blue-700"
                      >
                        View Results
                      </Link>
                    </>
                  ) : (
                    <div className="py-4 text-center">
                      <div className="mb-2 flex items-center justify-center gap-2 text-gray-400">
                        <svg
                          className="h-5 w-5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="8" x2="12" y2="12"></line>
                          <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                        <span className="font-semibold">Not Published</span>
                      </div>
                      <p className="text-sm text-gray-500">Results will be available soon</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {yearResults.length > 0 && (
        <div className="mt-10 rounded-lg border border-blue-200 bg-blue-50 p-6">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-blue-900">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
            Important Information
          </h3>
          <ul className="space-y-3 text-sm text-blue-900">
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-bold text-blue-600">&bull;</span>
              <span>
                Click on &quot;View Results&quot; to see the 1st Result List and waiting lists for
                each class.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-bold text-blue-600">&bull;</span>
              <span>Results are published as PDF documents which you can view and download.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-bold text-blue-600">&bull;</span>
              <span>
                If you are on a waiting list, you will be contacted if a seat becomes available.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-bold text-blue-600">&bull;</span>
              <span>
                For any queries regarding admission results, please contact the school
                administration.
              </span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

export default AdmissionResultList;
