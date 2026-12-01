import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import MainLayout from "./layouts/MainLayout";
import Home from "./pages/Home";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const ReviewDetail = lazy(() => import("./pages/ReviewDetail"));
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ backgroundColor: "var(--surface-page)", color: "var(--text-secondary)" }}
      className="min-h-[100dvh] flex items-center justify-center text-sm font-medium"
    >
      Loading...
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* Public Auth Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/auth/callback" element={<AuthCallback />} />

            {/* Main App Routes */}
            <Route element={<MainLayout />}>
              {/* Public Home Route */}
              <Route index element={<Home />} />

              {/* Authenticated Protected Routes */}
              <Route element={<ProtectedRoute />}>
                <Route path="dashboard" element={<Dashboard />} />
                <Route path="research" element={<Dashboard />} />
                <Route path="review/:reviewId" element={<ReviewDetail />} />
                <Route path="reviews/:reviewId" element={<ReviewDetail />} />
                <Route path="papers" element={<Dashboard />} />
                <Route path="chat" element={<Dashboard />} />
                <Route path="reports" element={<Dashboard />} />
                <Route path="report" element={<Dashboard />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
