import { MotionConfig } from "motion/react";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router";
import { Notice } from "./components/ui/Notice";
import { SceneHost } from "./components/ui/Scene";
import { ToastHost } from "./components/ui/Toast";
import { AuthProvider, Private } from "./hooks/useAuth";
import Landing from "./pages/Landing";

const Create = lazy(() => import("./pages/Studio"));
const Visit = lazy(() => import("./pages/Visit"));
const Keepsake = lazy(() => import("./pages/Keepsake"));
const Claim = lazy(() => import("./pages/Claim"));
const SignIn = lazy(() => import("./pages/SignIn"));
const MySpaces = lazy(() => import("./pages/MySpaces"));
const OwnerSpace = lazy(() => import("./pages/OwnerSpace"));
const EditSpace = lazy(() => import("./pages/EditSpace"));
const MemoryBook = lazy(() => import("./pages/MemoryBook"));
const Account = lazy(() => import("./pages/Account"));
const Admin = lazy(() => import("./pages/Admin"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Forgot = lazy(() => import("./pages/Password").then((m) => ({ default: m.Forgot })));
const Reset = lazy(() => import("./pages/Password").then((m) => ({ default: m.Reset })));

const TITLES: Record<string, string> = { "/": "Everglow: gifts that wait for the day", "/create": "Make a space · Everglow", "/my": "My spaces · Everglow", "/my/book": "Memory book · Everglow", "/login": "Sign in · Everglow", "/account": "Account · Everglow", "/admin": "Manage the site · Everglow", "/privacy": "Privacy · Everglow", "/k": "Your gift · Everglow", "/claim": "Made for you · Everglow" };
function Titles() {
  const { pathname } = useLocation();
  useEffect(() => { const t = TITLES[pathname.replace(/(.)\/$/, "$1")]; if (t) document.title = t; scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <AuthProvider><ToastHost>
          <Titles />
          <SceneHost />
          <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/create" element={<Create />} />
              <Route path="/t/:event" element={<Visit />} />
              <Route path="/k" element={<Keepsake />} />
              <Route path="/claim" element={<Claim />} />
              <Route path="/login" element={<SignIn />} />
              <Route path="/forgot" element={<Forgot />} />
              <Route path="/reset" element={<Reset />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/my" element={<Private><MySpaces /></Private>} />
              <Route path="/my/space" element={<Private><OwnerSpace /></Private>} />
              <Route path="/my/edit" element={<Private><EditSpace /></Private>} />
              <Route path="/my/book" element={<Private><MemoryBook /></Private>} />
              <Route path="/account" element={<Private><Account /></Private>} />
              <Route path="/admin" element={<Private><Admin /></Private>} />
              <Route path="*" element={<Notice title="There’s no page here"><p>The address may have a typo.</p><Link to="/" className="tag mt-7">Go to the start</Link></Notice>} />
            </Routes>
          </Suspense>
        </ToastHost></AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
