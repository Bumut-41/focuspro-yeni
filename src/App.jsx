import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext.jsx";
import { LocaleProvider } from "./i18n/LocaleContext.jsx";
import { useLocale } from "./i18n/LocaleContext.jsx";
import { AppHeader } from "./components/AppHeader.jsx";
import { TestChromeProvider, useTestChrome } from "./test/TestChromeContext.jsx";
import { ProtectedRoute } from "./components/ProtectedRoute.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import ViewAsUserPage, { ViewAsBar } from "./pages/ViewAsUserPage.jsx";
import { useAuth } from "./auth/AuthContext.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import ProductTestPage from "./pages/ProductTestPage.jsx";
import ProductReportPage from "./pages/ProductReportPage.jsx";
import ProductProgramPage from "./pages/ProductProgramPage.jsx";
import ProductCommentaryPage from "./pages/ProductCommentaryPage.jsx";
import ProductConsultationPage from "./pages/ProductConsultationPage.jsx";
import CorporateApplyPage from "./pages/CorporateApplyPage.jsx";
import SpecialistApplyPage from "./pages/SpecialistApplyPage.jsx";
import CentersPage from "./pages/CentersPage.jsx";
import ContactPage from "./pages/ContactPage.jsx";
import MetricDetailPage from "./pages/MetricDetailPage.jsx";
import ProgramTrialPage from "./pages/ProgramTrialPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import CompleteProfilePage from "./pages/CompleteProfilePage.jsx";
import InvitePage from "./pages/InvitePage.jsx";
import BuyTestPage from "./pages/BuyTestPage.jsx";
import SpecialistBuyPage from "./pages/SpecialistBuyPage.jsx";

const TestFlowPage = lazy(() => import("./pages/TestFlowPage.jsx"));

function Shell({ children }) {
  const { immersive } = useTestChrome();
  const { pathname } = useLocation();
  const isLanding =
    pathname === "/" ||
    pathname.startsWith("/urun/") ||
    pathname.startsWith("/kurumsal-basvuru") ||
    pathname.startsWith("/uzman-basvuru") ||
    pathname.startsWith("/merkezler") ||
    pathname.startsWith("/iletisim") ||
    pathname.startsWith("/olcum/");

  return (
    <div className={immersive ? "app-shell app-shell--immersive" : "app-shell"}>
      <ViewAsBar />
      {!immersive && <AppHeader />}
      <main
        className={
          immersive
            ? "app-shell-main app-shell-main--immersive"
            : isLanding
              ? "app-shell-main app-shell-main--landing"
              : "app-shell-main"
        }
      >
        {children}
      </main>
    </div>
  );
}

/* Süper admin görüntülemesinde test başlatılmaz (kayıt/kredi yazar). */
function ViewAsTestGuard({ children }) {
  const { isViewAs } = useAuth();
  if (!isViewAs) return children;
  return (
    <div className="fp-page" style={{ padding: 24 }}>
      <p className="fp-alert fp-alert--info">
        Salt okunur görüntüleme: bu kullanıcı adına test başlatılamaz. Kullanıcı bu sayfada testi başlatır.
      </p>
    </div>
  );
}

function AppRoutes() {
  const { t } = useLocale();

  return (
    <Routes>
      <Route path="/giris" element={<LoginPage />} />
      <Route path="/kayit" element={<RegisterPage />} />
      <Route path="/davet/:token" element={<InvitePage />} />
      <Route
        path="/profil-tamamla"
        element={
          <ProtectedRoute>
            <CompleteProfilePage />
          </ProtectedRoute>
        }
      />
      <Route path="/" element={<HomePage />} />
      <Route path="/urun/focusprolab-testi" element={<ProductTestPage />} />
      <Route path="/urun/pdf-rapor" element={<ProductReportPage />} />
      <Route path="/urun/gelisim-programi" element={<ProductProgramPage />} />
      <Route path="/urun/uzman-yorumu" element={<ProductCommentaryPage />} />
      <Route path="/urun/uzman-gorusmesi" element={<ProductConsultationPage />} />
      <Route path="/kurumsal-basvuru" element={<CorporateApplyPage />} />
      <Route path="/uzman-basvuru" element={<SpecialistApplyPage />} />
      <Route path="/merkezler" element={<CentersPage />} />
      <Route path="/iletisim" element={<ContactPage />} />
      <Route path="/olcum/:slug" element={<MetricDetailPage />} />
      <Route path="/urun/gelisim-programi/deneme" element={<ProgramTrialPage />} />
      <Route
        path="/panel"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/test-satin-al"
        element={
          <ProtectedRoute>
            <BuyTestPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/uzman-test-satin-al"
        element={
          <ProtectedRoute>
            <SpecialistBuyPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/test"
        element={
          <ProtectedRoute>
            <ViewAsTestGuard>
              <Suspense fallback={<p className="fp-loading">{t("common.testLoading")}</p>}>
                <TestFlowPage />
              </Suspense>
            </ViewAsTestGuard>
          </ProtectedRoute>
        }
      />
      <Route
        path="/kullanici-gorunumu/:id"
        element={
          <ProtectedRoute>
            <ViewAsUserPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute>
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <LocaleProvider>
      <AuthProvider>
        <TestChromeProvider>
          <BrowserRouter>
            <Shell>
              <AppRoutes />
            </Shell>
          </BrowserRouter>
        </TestChromeProvider>
      </AuthProvider>
    </LocaleProvider>
  );
}
