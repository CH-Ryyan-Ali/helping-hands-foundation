/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { RouterProvider, useRouter } from './lib/router';
import { usePageMeta } from './lib/seo';
import { HomePage } from './pages/HomePage';

const DonatePage = lazy(() =>
  import('./pages/DonatePage').then((mod) => ({ default: mod.DonatePage })),
);
const JoinPage = lazy(() =>
  import('./pages/JoinPage').then((mod) => ({ default: mod.JoinPage })),
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((mod) => ({ default: mod.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./pages/LoginPage').then((mod) => ({ default: mod.RegisterPage })),
);
const PortalPage = lazy(() =>
  import('./pages/PortalPage').then((mod) => ({ default: mod.PortalPage })),
);
const AdminPage = lazy(() => import('./pages/AdminPage'));
const VerifyPage = lazy(() =>
  import('./pages/VerifyPage').then((mod) => ({ default: mod.VerifyPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/LegalPages').then((mod) => ({ default: mod.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import('./pages/LegalPages').then((mod) => ({ default: mod.TermsPage })),
);
const CookieSettingsModal = lazy(() =>
  import('./pages/LegalPages').then((mod) => ({ default: mod.CookieSettingsModal })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((mod) => ({ default: mod.NotFoundPage })),
);

function LazyCookieSettingsModal() {
  const { cookieOpen } = useApp();
  if (!cookieOpen) return null;
  return (
    <Suspense fallback={null}>
      <CookieSettingsModal />
    </Suspense>
  );
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(_error: Error) {
    return {
      hasError: true,
      message: 'An unexpected display error occurred. Please reload the page.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Prevent uncaught render error from blanking the page
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-bone px-5 text-center">
          <div className="w-full max-w-md rounded-3xl border border-ink/8 bg-white p-8 shadow-sm">
            <p className="font-heading text-[11px] font-bold uppercase tracking-[0.2em] text-maroon">
              Helping Hands Foundation
            </p>
            <h1 className="mt-3 font-heading text-xl font-extrabold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink/60">
              {this.state.message}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-10 items-center justify-center rounded-full bg-maroon px-5 text-sm font-semibold text-white transition hover:bg-maroon-deep"
              >
                Reload page
              </button>
              <a
                href="/"
                className="inline-flex h-10 items-center justify-center rounded-full border border-ink/12 px-5 text-sm font-semibold text-ink/70 transition hover:border-maroon/40 hover:text-maroon"
              >
                Back to home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bone">
      <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
    </div>
  );
}

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Helping Hands Foundation — Donate, volunteer, change a life',
    description:
      "Helping Hands Foundation delivers free education, women's skills training, food relief and community support across Islamabad and Peshawar. Donate or sponsor a programme today.",
  },
  '/donate': {
    title: 'Donate — Helping Hands Foundation',
    description:
      'Support classrooms, women’s skills benches and community relief in Islamabad and Peshawar via Bank Account, EasyPaisa or JazzCash.',
  },
  '/join': {
    title: 'Join as a Volunteer — Helping Hands Foundation',
    description:
      'Apply to serve with Helping Hands Foundation teams in Islamabad and Peshawar and receive your digital volunteer ID card.',
  },
  '/verify': {
    title: 'Verify Volunteer ID — Helping Hands Foundation',
    description:
      'Scan a volunteer QR code or enter a permanent HHF ID number to verify active volunteer status.',
  },
  '/login': {
    title: 'Volunteer Log In — Helping Hands Foundation',
    description: 'Sign in to access your Helping Hands Foundation volunteer portal and digital ID.',
  },
  '/register': {
    title: 'Create Account — Helping Hands Foundation',
    description: 'Create your volunteer account to submit and track your Helping Hands Foundation application.',
  },
  '/portal': {
    title: 'Volunteer Portal — Helping Hands Foundation',
    description: 'View your volunteer application status, profile details, and scannable 3D digital ID card.',
  },
  '/admin': {
    title: 'Admin Panel — Helping Hands Foundation',
    description: 'Administration console for Helping Hands Foundation.',
  },
  '/privacy': {
    title: 'Privacy Policy — Helping Hands Foundation',
    description: 'How Helping Hands Foundation collects, protects, and handles enquiry and volunteer information.',
  },
  '/terms': {
    title: 'Terms & Conditions — Helping Hands Foundation',
    description: 'Terms governing use of the Helping Hands Foundation website, donations, and volunteering.',
  },
};

function RouteSwitch() {
  const { location } = useRouter();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const isVerifySubpath = path.startsWith('/verify/');
  let verifyIdFromPath = '';
  if (isVerifySubpath) {
    const rawSegment = path.slice('/verify/'.length);
    try {
      verifyIdFromPath = decodeURIComponent(rawSegment);
    } catch {
      verifyIdFromPath = rawSegment;
    }
  }
  const meta =
    isVerifySubpath || path === '/verify'
      ? ROUTE_META['/verify']
      : ROUTE_META[path] || {
          title: 'Page Not Found — Helping Hands Foundation',
          description: 'The requested page on Helping Hands Foundation could not be found.',
        };

  usePageMeta({
    title: meta.title,
    description: meta.description,
    path,
  });

  if (path === '/verify' || isVerifySubpath) {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <VerifyPage initialId={verifyIdFromPath} />
      </Suspense>
    );
  }

  let content: ReactNode;
  switch (path) {
    case '/':
      return <HomePage />;
    case '/donate':
      content = <DonatePage />;
      break;
    case '/join':
      content = <JoinPage />;
      break;
    case '/login':
      content = <LoginPage />;
      break;
    case '/register':
      content = <RegisterPage />;
      break;
    case '/portal':
      content = <PortalPage />;
      break;
    case '/admin':
      content = <AdminPage />;
      break;
    case '/privacy':
      content = <PrivacyPage />;
      break;
    case '/terms':
      content = <TermsPage />;
      break;
    default:
      content = <NotFoundPage />;
      break;
  }

  return <Suspense fallback={<RouteLoadingFallback />}>{content}</Suspense>;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <RouterProvider>
        <AppProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-maroon focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
          >
            Skip to main content
          </a>
          <RouteSwitch />
          <LazyCookieSettingsModal />
        </AppProvider>
      </RouterProvider>
    </AppErrorBoundary>
  );
}
