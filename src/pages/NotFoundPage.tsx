import { ArrowLeft, Home } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { Link } from '../lib/router';
import { ThemeStyle } from '../lib/theme';

export function NotFoundPage() {
  const { siteData } = useApp();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bone px-5 py-20 text-center">
      {siteData && <ThemeStyle settings={siteData.settings} />}
      <BrandLogo logoUrl={siteData?.settings.logo_url} imageClassName="h-14 w-20" />
      <p className="mt-6 font-heading text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
        Error 404
      </p>
      <h1 className="mt-3 font-heading text-[2rem] font-extrabold tracking-[-0.03em] text-ink sm:text-[2.6rem]">
        Page Not Found
      </h1>
      <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-ink/65">
        The page you're looking for may have moved or no longer exists. Let's get you back to our
        work.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => window.history.back()}
          className="inline-flex items-center gap-2 rounded-full border border-ink/12 bg-white px-5 py-3 text-sm font-semibold text-ink/75 transition hover:border-maroon/40 hover:text-maroon"
        >
          <ArrowLeft className="h-4 w-4" />
          Go back
        </button>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-3 text-sm font-semibold text-white transition hover:bg-maroon-deep"
        >
          <Home className="h-4 w-4" />
          Back to Home
        </Link>
      </div>
    </div>
  );
}
