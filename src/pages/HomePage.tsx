import { LoaderCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { sanitizeClientUrl } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import { Navbar } from '../components/Navbar';
import { Hero } from '../components/Hero';
import { AboutSection } from '../components/AboutSection';
import { FocusAreasSection } from '../components/FocusAreasSection';
import { ProjectsSection } from '../components/ProjectsSection';
import { TeamCarouselSection } from '../components/TeamCarouselSection';
import { PartnersSection } from '../components/PartnersSection';
import { FooterSection } from '../components/FooterSection';

export function HomePage() {
  const { siteData, loadingSite, siteError, refreshSite } = useApp();

  if (siteError && !siteData) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bone px-5 text-center">
        <p className="font-heading text-lg font-extrabold text-ink">Unable to load website</p>
        <p className="mt-2 max-w-md text-[13.5px] text-ink/60">{siteError}</p>
        <button
          type="button"
          onClick={() => {
            void refreshSite();
          }}
          className="mt-5 rounded-full bg-maroon px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-maroon-deep"
        >
          Try again
        </button>
      </div>
    );
  }

  if (loadingSite || !siteData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  const { settings, focusAreas, projects, team, partners } = siteData;
  const donateHref = sanitizeClientUrl(settings.donate_url, { fallback: '/donate' });

  return (
    <div className="min-h-screen bg-background">
      <ThemeStyle settings={settings} />
      <Navbar donateHref={donateHref} logoUrl={settings.logo_url} />
      <main id="main-content">
        <Hero settings={settings} donateHref={donateHref} />
        <AboutSection
          heading={settings.about_heading}
          description={settings.about_description}
          logoUrl={settings.logo_url}
        />
        {settings.show_focus && (
          <FocusAreasSection
            heading={settings.work_heading}
            description={settings.work_description}
            areas={focusAreas}
          />
        )}
        {settings.show_projects && (
          <ProjectsSection
            heading={settings.projects_heading}
            description={settings.projects_description}
            projects={projects}
          />
        )}
        {settings.show_team && (
          <TeamCarouselSection
            members={team}
            heading={settings.team_heading}
            description={settings.team_description}
          />
        )}
        {settings.show_sponsors && (
          <PartnersSection
            heading={settings.sponsors_heading}
            description={settings.sponsors_description}
            partners={partners}
            donateHref={donateHref}
          />
        )}
      </main>
      {settings.show_contact && (
        <FooterSection
          heading={settings.contact_heading}
          description={settings.contact_description}
          settings={settings}
          areas={focusAreas}
          donateHref={donateHref}
        />
      )}
    </div>
  );
}
