/**
 * Signup Page
 *
 * Implements [FE-11] User Registration & Session Integration
 */

import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AUTH_INPUT_CLASS, AuthCard, PasswordInput } from "../components/auth/AuthCard";
import { useAuth } from "../context/AuthContext";
import { resolvePostAuthDestination } from "../lib/authRedirect";

export default function Signup() {
  const navigate = useNavigate();
  const location = useLocation();
  const { register, isAuthenticated } = useAuth();

  const [name, setName] = useState("");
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

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setIsSubmitting(true);
    try {
      await register(email, password, name.trim() || undefined);
      navigate(getDestination(), { replace: true });
    } catch (err: any) {
      setError(err.message || "Failed to create account. Please verify your details.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Create an account"
      error={error}
      footerPrompt="Already have an account?"
      footerLinkLabel="Log in"
      footerLinkTo="/login"
      footerLinkState={location.state}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1.5">Full Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Dr. Alan Turing"
            style={{ background: "var(--color-surface)" }}
            className={AUTH_INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="researcher@university.edu"
            style={{ background: "var(--color-surface)" }}
            className={AUTH_INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-500 mb-1.5">Password</label>
          <PasswordInput
            value={password}
            onChange={setPassword}
            placeholder="Enter password (min 6 characters)"
            autoComplete="new-password"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          style={{ background: "var(--color-accent)" }}
          className="w-full py-2.5 px-4 rounded-[var(--radius-sm)] text-neutral-900 font-bold text-sm transition shadow-xs hover:opacity-90 disabled:opacity-60 cursor-pointer mt-2"
        >
          {isSubmitting ? "Creating account..." : "Sign Up"}
        </button>
      </form>
    </AuthCard>
  );
}
