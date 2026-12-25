import './Chart.css';
import Image from 'next/image';
import type { StaticImageData } from 'next/image';
import Link from '@/components/Link';

import image01 from '../assets/images/01.png';
import academicImage from '../assets/images/academic.png';
import officeOrderImage from '../assets/images/office-order.png';
import classRoutineSyllabusImage from '../assets/images/Class-Routine_Syllabus.jpg';
import admissionImage from '../assets/images/admission.png';
import dataSymbolImage from '../assets/images/datasymbol.png';
import resultIconImage from '../assets/images/Result-Icon-2.png';
import formFillupImage from '../assets/images/Form-Fillup.png';
import citizenImage from '../assets/images/citizen.png';
import apaCabImage from '../assets/images/apa_cab.png';
import coEducationalActivitiesImage from '../assets/images/Co-educational-activities.jpg';
import onlineClassImage from '../assets/images/Online-Class.jpg';
import miscImage from '../assets/images/0-1.png';
import emergencyCallServicesImage from '../assets/images/Emergency-call-Services.jpg';
import { ChartRoutineLinks } from './chart/ChartRoutineLinks';
import { ChartSyllabusLinks } from './chart/ChartSyllabusLinks';
import { ChartCitizenLink } from './chart/ChartCitizenLink';
import { isExternalHref } from '@/lib/links';
import { classLabel, type SchoolClass } from '@school/shared-schemas';

export type ChartProps = {
  school?: {
    links?: {
      results?: string | null;
    };
    classes?: SchoolClass[];
  };
  /** Classes the school admits (admission settings `class_list`). */
  admissionClasses?: number[];
};

function BoxImage({ src, alt }: { src: StaticImageData; alt: string }) {
  return (
    <Image
      width={150}
      height={150}
      src={src}
      className="thumbs wp-post-image"
      alt={alt}
      loading="lazy"
      sizes="150px"
    />
  );
}

export function Chart({ school, admissionClasses = [] }: ChartProps) {
  const resultsUrl = school?.links?.results ?? '/result';
  const classes = school?.classes ?? [];
  const registrationLinks = [
    { href: '/registration/class-6', cls: 6, text: classLabel(6, 'bn') },
    { href: '/registration/class-8', cls: 8, text: classLabel(8, 'bn') },
    { href: '/registration/junior-scholarship', cls: 8, text: 'জুনিয়র বৃত্তি' },
    { href: '/registration/class-9', cls: 9, text: classLabel(9, 'bn') },
  ].filter(({ cls }) => classes.some((c) => c.class === cls));

  return (
    // Link menus only: data-nosnippet stops Google quoting them as the search description.
    <div className="front-boxs-area" data-nosnippet>
      <div className="boxs-front">
        <div className="boxs-front-board">
          <div className="row">
            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>বিদ্যালয় প্রশাসন</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={image01} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <Link href="/message-from-head">প্রধান শিক্ষক</Link>
                      </li>
                      <li>
                        <a>সহকারী প্রধান শিক্ষক</a>
                      </li>
                      <li>
                        <a>একাডেমিক কাউন্সিল</a>
                      </li>
                      <li>
                        <a>অরগ্যানোগ্রাম</a>
                      </li>
                      <li>
                        <Link href="/teacher-list">শিক্ষকবৃন্দ</Link>
                      </li>
                      <li>
                        <Link href="/staff-list">কর্মচারীবৃন্দ</Link>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>একাডেমিক/রুটিন</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={academicImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ChartRoutineLinks classes={classes} />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>অফিস আদেশ/বিজ্ঞপ্তি</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={officeOrderImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <button type="button" className="as-link" title="সভার নোটিশ">
                          সভার নোটিশ
                        </button>
                      </li>
                      <li>
                        <button type="button" className="as-link" title="অন্যান্য নোটিশ">
                          অন্যান্য নোটিশ
                        </button>
                      </li>
                      <li>
                        <button type="button" className="as-link" title="অফিস আদেশ">
                          অফিস আদেশ
                        </button>
                      </li>
                      <li>
                        <button type="button" className="as-link" title="সরকারি আদেশ">
                          সরকারি আদেশ
                        </button>
                      </li>
                      <li>
                        <button type="button" className="as-link" title="অনাপত্তি পত্র (NOC) ">
                          অনাপত্তি পত্র (NOC)
                        </button>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>সিলেবাস</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={classRoutineSyllabusImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ChartSyllabusLinks classes={classes} />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>ভর্তি সম্পর্কিত</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={admissionImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      {admissionClasses.map((cls) => (
                        <li key={cls}>
                          <Link href="/admission">{classLabel(cls, 'bn')}</Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>ডাটাবেজ</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={dataSymbolImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <a>বিদ্যালয় ডাটাবেজ</a>
                      </li>
                      <li>
                        <a>শিক্ষক ডাটাবেজ</a>
                      </li>
                      <li>
                        <a>স্টাফ ডাটাবেজ</a>
                      </li>
                      <li>
                        <a>স্টুডেন্ট ডাটাবেজ</a>
                      </li>
                      <li>
                        <a>ই-পেমেন্ট</a>
                      </li>
                      <li>
                        <a>ই-লাইব্রেরি</a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>ফলাফল</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={resultIconImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      {classes
                        .map(({ class: cls }) => ({ cls, label: classLabel(cls, 'bn') }))
                        .map(({ cls, label }) => (
                          <li key={cls}>
                            {isExternalHref(resultsUrl) ? (
                              <a href={resultsUrl} target="_blank" rel="noopener noreferrer">
                                {label}
                              </a>
                            ) : (
                              <Link href={resultsUrl}>{label}</Link>
                            )}
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>রেজিস্ট্রেশন সম্পর্কিত</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={formFillupImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      {registrationLinks.map(({ href, text }) => (
                        <li key={href}>
                          <Link href={href}>{text}</Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>সিটিজেন চার্টার</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={citizenImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ChartCitizenLink />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>বার্ষিক কর্মসম্পাদন চুক্তি</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={apaCabImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <a>নোটিশ</a>
                      </li>
                      <li>
                        <a>অফিস আদেশ</a>
                      </li>
                      <li>
                        <a>প্রজ্ঞাপন/কর্মপদ্ধতি/কাঠামো</a>
                      </li>
                      <li>
                        <a>নীতিমালা/চুক্তি/অগ্রগতি</a>
                      </li>
                      <li>
                        <a>প্রতিবেদন</a>
                      </li>
                      <li>
                        <a>আঞ্চলিক কার্যালয়ের চুক্তিসমূহ</a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>সহশিক্ষা কার্যক্রম</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={coEducationalActivitiesImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <a>ডিবেটিং সোসাইটি</a>
                      </li>
                      <li>
                        <a>বয়েজ স্কাউটস্</a>
                      </li>
                      <li>
                        <a>রেড ক্রিসেন্ট</a>
                      </li>
                      <li>
                        <a>ক্লাবসমূহ</a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>অনলাইন শিক্ষা</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={onlineClassImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      {classes.map(({ class: cls }) => (
                        <li key={cls}>
                          <a>{classLabel(cls, 'bn')}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>বিবিধ</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={miscImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <a>সরকারি ছুটির তালিকা</a>
                      </li>
                      <li>
                        <a>হলিডে লিস্ট শিক্ষা প্রতিষ্ঠান</a>
                      </li>
                      <li>
                        <a>মেডিকেল সেন্টার</a>
                      </li>
                      <li>
                        <a>উদ্ভাবন কর্ণার</a>
                      </li>
                      <li>
                        <a>ইন-হাউস ট্রেনিং</a>
                      </li>
                      <li>
                        <a href="http://cga.portal.gov.bd/sites/default/files/files/cga.portal.gov.bd/page/9e02aa22_ffef_4f13_bff5_8aee0e73fb9e/pay_civil2015.pdf">
                          জাতীয় বেতনস্কেল ২০১৫
                        </a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-6 text-left">
              <div className="box-item">
                <div className="box-title">
                  <h3>জরুরি কল ও সেবা</h3>
                </div>
                <div className="flex">
                  <div className="box-img">
                    <BoxImage src={emergencyCallServicesImage} alt="" />
                  </div>
                  <div className="box-text">
                    <ul>
                      <li>
                        <a>হেল্পডেস্ক</a>
                      </li>
                      <li>
                        <a>কল সেন্টারসমূহ</a>
                      </li>
                      <li>
                        <a>ফোনে ডাক্তারের সেবা</a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
