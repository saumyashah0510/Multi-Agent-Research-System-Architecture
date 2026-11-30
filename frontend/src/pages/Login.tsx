/**
 * Login Page
 *
 * Implements [FE-11] Authentication UI & Session Integration
 */

import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AUTH_INPUT_CLASS, AuthCard, PasswordInput } from "../components/auth/AuthCard";
import { useAuth } from "../context/AuthContext";
import { resolvePostAuthDestination } from "../lib/authRedirect";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getDestination = () => resolvePostAuthDestination((location.state as any)?.from);

  React.useEffect(() => {
    if (isAuthenticated) {
      navigate(getDestination(), { replace: true });
    }
  }, [isAuthenticated, navigate, location.state]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await login(email, password);
      navigate(getDestination(), { replace: true });
    } catch (err: any) {
      setError(err.message || "Invalid email or password. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      mode="signin"
      returnTo={getDestination()}
      error={error}
      onError={(err) => setError(err)}
      footerPrompt="Don't have an account?"
      footerLinkLabel="Sign up now"
      footerLinkTo="/signup"
      footerLinkState={location.state}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1.5">Login</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            style={{ background: "var(--color-surface)" }}
            className={AUTH_INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1.5">Password</label>
          <PasswordInput
            value={password}
            onChange={setPassword}
            placeholder="Enter password"
            autoComplete="current-password"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          style={{ background: "var(--color-accent)" }}
          className="w-full py-2.5 px-4 rounded-[var(--radius-sm)] text-neutral-900 font-bold text-sm transition shadow-xs hover:opacity-90 disabled:opacity-60 cursor-pointer mt-2"
        >
          {isSubmitting ? "Signing in..." : "Login"}
        </button>
      </form>
    </AuthCard>
  );
}
