import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SITE_CONTACT } from '../data/siteConstants';
import { useApp } from '../context/AppContext';
import { Link } from '../lib/router';
import { ThemeStyle } from '../lib/theme';

const UPDATED_DATE = '3 December 2026';

const PRIVACY_DATA = {
  title: 'Privacy Policy',
  intro:
    'This policy explains what information Helping Hands Foundation collects when you use this website, why we collect it, and the choices you have. It covers our work in Islamabad and Peshawar.',
  sections: [
    {
      heading: 'Who we are',
      body: [
        "Helping Hands Foundation is a registered welfare organisation working across Islamabad and Peshawar on education, women's empowerment, community support, and humanity and welfare programmes.",
        `For any question about this policy or your information, contact us at ${SITE_CONTACT.email} or ${SITE_CONTACT.phone}.`,
      ],
    },
    {
      heading: 'Information we collect',
      body: [
        'Contact enquiries: when you send a message through our contact form we receive your name, email address, the subject you choose and your message.',
        'Volunteer applications: when you apply to volunteer we collect your full name, email address, phone number, city, the role you are applying for, your motivation and, if you choose to add one, a profile photo. Volunteer accounts also show whether your application is pending, approved or rejected.',
        'Donations: we do not collect or store card or bank details on this website. Donations are arranged directly with our team by phone, WhatsApp or email.',
        'Technical information: our hosting provider processes standard request data such as your IP address and browser type in order to deliver the site and keep it secure.',
      ],
    },
    {
      heading: 'How we use your information',
      body: [
        'To reply to your enquiry and to follow up on donations, sponsorship or volunteering.',
        'To review volunteer applications, issue volunteer ID cards and manage approved volunteers.',
        'To keep the website secure, prevent spam and understand which pages are useful so we can improve them.',
        'We do not sell your information, and we do not use it for advertising profiles.',
      ],
    },
    {
      heading: 'Sharing',
      body: [
        'We share information only with the service providers that run this website — secure hosting, email delivery and, where enabled, analytics — and only as far as needed to provide those services.',
        'We may disclose information where we are legally required to do so, or to protect the safety of our team and the communities we serve.',
      ],
    },
    {
      heading: 'Cookies and analytics',
      body: [
        'Essential storage keeps you signed in and remembers your cookie choice. These are needed for the site to work.',
        'Analytics cookies are switched off until you accept them, and you can change your choice at any time using the Cookie settings link in the footer.',
      ],
    },
    {
      heading: 'How long we keep information',
      body: [
        'Enquiries are kept for up to two years so we can follow up on donations and partnerships. Volunteer records are kept while your account is active and for a reasonable period afterwards for reporting purposes. You can ask us to delete your enquiry or volunteer record at any time.',
      ],
    },
    {
      heading: 'Your rights',
      body: [
        'You can ask us for a copy of the information we hold about you, ask us to correct it, or ask us to delete it. You can also withdraw your consent to analytics at any time.',
        `Send your request to ${SITE_CONTACT.email} and we will respond within a reasonable period.`,
      ],
    },
    {
      heading: 'Children',
      body: [
        'Volunteer registration is intended for people aged 18 and over. If you are younger and would like to help, please contact us together with a parent or guardian.',
      ],
    },
    {
      heading: 'Security',
      body: [
        'This website is served over an encrypted HTTPS connection. Access to volunteer and enquiry records is restricted to authorised administrators, and volunteer profile photos are stored privately.',
      ],
    },
    {
      heading: 'Changes to this policy',
      body: [
        'If we change how we handle information we will update this page and the date shown above. Significant changes will also be highlighted on the website.',
      ],
    },
  ],
};

const TERMS_DATA = {
  title: 'Terms & Conditions',
  intro:
    'These terms apply when you use the Helping Hands Foundation website, contact us, donate, or apply to volunteer. By using the site you agree to them.',
  sections: [
    {
      heading: 'About these terms',
      body: [
        'This website is operated by Helping Hands Foundation, a registered welfare organisation with offices in Islamabad and Peshawar. "We" and "us" refer to the foundation.',
      ],
    },
    {
      heading: 'Using the website',
      body: [
        'You may browse the site, read about our programmes, contact us, and apply to volunteer. You agree to use the site lawfully and not to interfere with its operation, attempt to access restricted areas, or submit false information.',
      ],
    },
    {
      heading: 'Donations',
      body: [
        'Donations are arranged directly with our team by phone, WhatsApp or email — this website does not process card payments. We will confirm the amount, purpose and method before any transfer.',
        'Donations are used for the programmes described to you at the time of giving. If a specific programme is fully funded we will apply the funds to a closely related programme and tell you if you ask. Please keep your transfer confirmation; we can provide a receipt on request.',
      ],
    },
    {
      heading: 'Volunteering',
      body: [
        'Submitting a volunteer application does not create a placement. Applications are reviewed by our administrators and remain pending until approved.',
        "Approved volunteers agree to follow the foundation's code of conduct, safeguard the privacy of the people we serve, and only act on behalf of the foundation when authorised. Volunteering is unpaid and does not create an employment relationship.",
        'Volunteer ID cards are issued for identification only, remain the property of the foundation, and must be returned or reported if lost or when your volunteering ends.',
      ],
    },
    {
      heading: 'Content and intellectual property',
      body: [
        "The foundation's name, logo, text, photographs and design on this site belong to Helping Hands Foundation or are used with permission. You may share links to our pages, but you may not copy or republish our content for commercial use without written permission.",
      ],
    },
    {
      heading: 'Third-party links',
      body: [
        'We link to services such as WhatsApp and social media platforms. Those services have their own terms and privacy policies, and we are not responsible for their content or practices.',
      ],
    },
    {
      heading: 'Accuracy of information',
      body: [
        'We keep programme information up to date, but details such as schedules, locations and funding status can change. Please confirm anything important with our team before acting on it.',
      ],
    },
    {
      heading: 'Limitation of liability',
      body: [
        'The website is provided as-is. To the extent permitted by law, we are not liable for indirect or consequential loss arising from your use of the site. Nothing in these terms limits liability that cannot be limited by law.',
      ],
    },
    {
      heading: 'Governing law',
      body: [
        'These terms are governed by the laws of the Islamic Republic of Pakistan, and disputes are subject to the jurisdiction of the courts of Islamabad.',
      ],
    },
    {
      heading: 'Changes and contact',
      body: [
        `We may update these terms from time to time; the date above shows the latest version. Questions? Email ${SITE_CONTACT.email} or call ${SITE_CONTACT.phone}.`,
      ],
    },
  ],
};

function LegalLayout({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string;
  sections: { heading: string; body: string[] }[];
}) {
  const { siteData } = useApp();
  const phone = siteData?.settings.contact_phone || SITE_CONTACT.phone;

  return (
    <div className="min-h-screen bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandLogo logoUrl={siteData?.settings.logo_url} imageClassName="h-11 w-16" />
        </Link>
        <nav aria-label="Legal pages" className="flex items-center gap-4 text-[13px] font-semibold text-ink/60">
          <Link to="/" className="transition hover:text-maroon">
            Home
          </Link>
          <Link to="/join" className="transition hover:text-maroon">
            Volunteer
          </Link>
        </nav>
      </header>

      <main id="main-content" className="mx-auto max-w-4xl px-5 pb-16 sm:px-8">
        <article className="rounded-3xl border border-ink/5 bg-white p-6 shadow-[0_40px_90px_-70px_rgba(31,41,55,0.6)] sm:p-10">
          <p className="font-heading text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
            Legal
          </p>
          <h1 className="mt-3 font-heading text-[1.9rem] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[2.4rem]">
            {title}
          </h1>
          <p className="mt-2 text-[12px] font-medium uppercase tracking-[0.14em] text-ink/45">
            Last updated {UPDATED_DATE}
          </p>
          <p className="mt-6 rounded-2xl bg-bone/70 px-4 py-3.5 text-[14.5px] leading-[1.8] text-ink/70">
            {intro}
          </p>

          <div className="mt-9 space-y-7">
            {sections.map((sec, idx) => (
              <section key={sec.heading}>
                <h2 className="font-heading text-[15px] font-extrabold tracking-tight text-ink">
                  {idx + 1}. {sec.heading}
                </h2>
                <div className="mt-2 space-y-2.5 text-[14px] leading-[1.8] text-ink/65">
                  {sec.body.map((para) => (
                    <p key={para}>{para}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="mt-10 rounded-2xl bg-bone px-5 py-4 text-[13.5px] leading-relaxed text-ink/65">
            Questions about this page? Email{' '}
            <a
              href={`mailto:${SITE_CONTACT.email}`}
              className="font-semibold text-maroon underline decoration-gold/50 underline-offset-2"
            >
              {SITE_CONTACT.email}
            </a>{' '}
            or call{' '}
            <a
              href={`tel:${phone.replace(/\s/g, '')}`}
              className="font-semibold text-maroon underline decoration-gold/50 underline-offset-2"
            >
              {phone}
            </a>
            .
          </div>
        </article>

        <nav
          aria-label="Footer"
          className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-ink/55"
        >
          <Link to="/privacy" className="transition hover:text-maroon">
            Privacy Policy
          </Link>
          <Link to="/terms" className="transition hover:text-maroon">
            Terms &amp; Conditions
          </Link>
          <Link to="/" className="transition hover:text-maroon">
            Back to home
          </Link>
        </nav>
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return <LegalLayout {...PRIVACY_DATA} />;
}

export function TermsPage() {
  return <LegalLayout {...TERMS_DATA} />;
}

export function CookieSettingsModal() {
  const { cookieOpen, setCookieOpen, toast } = useApp();
  const [analyticsEnabled, setAnalyticsEnabled] = useState(() => {
    try {
      return window.localStorage.getItem('hhf_cookie_analytics') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!cookieOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCookieOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cookieOpen, setCookieOpen]);

  if (!cookieOpen) return null;

  const savePreference = (enabled: boolean) => {
    try {
      window.localStorage.setItem('hhf_cookie_analytics', enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    setAnalyticsEnabled(enabled);
    setCookieOpen(false);
    toast.success('Cookie preferences saved');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cookie-modal-title"
      onClick={() => setCookieOpen(false)}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setCookieOpen(false)}
          aria-label="Close cookie settings"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/45 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="font-heading text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
          Privacy
        </p>
        <h2 id="cookie-modal-title" className="mt-2 font-heading text-lg font-extrabold text-ink">
          Cookie settings
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
          Essential storage keeps you signed in and remembers your preferences. Analytics cookies
          are optional.
        </p>

        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-ink">Essential storage</p>
              <p className="text-[11.5px] text-ink/50">Always active for security &amp; sign-in</p>
            </div>
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-maroon">
              Active
            </span>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-ink/10 bg-white px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-ink">Analytics</p>
              <p className="text-[11.5px] text-ink/50">Helps us understand page visits</p>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="h-4 w-4 accent-maroon"
            />
          </label>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={() => savePreference(false)}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-ink/12 text-[13px] font-semibold text-ink/65 transition hover:border-maroon/35 hover:text-maroon"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => savePreference(analyticsEnabled)}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-maroon text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
          >
            Save preferences
          </button>
        </div>
      </div>
    </div>
  );
}
