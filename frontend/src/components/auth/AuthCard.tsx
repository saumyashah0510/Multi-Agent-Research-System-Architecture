import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import SocialLoginButtons from "./SocialLoginButtons";
import scholarisLogo from "../../images/Scholaris_logo.png";
import loginImg from "../../images/Login_img.png";

export const AUTH_INPUT_CLASS =
  "w-full px-3.5 py-2.5 rounded-[var(--radius-sm)] border border-transparent text-sm text-neutral-800 placeholder-neutral-400 focus:bg-white focus:border-neutral-300 focus:outline-none transition";

interface AuthCardProps {
  title: string;
  mode: "signin" | "signup";
  returnTo: string;
  error: string | null;
  onError: (err: string) => void;
  footerPrompt: string;
  footerLinkLabel: string;
  footerLinkTo: string;
  footerLinkState?: unknown;
  children: React.ReactNode;
}

/**
 * Shared split-screen card layout for Login and Signup pages.
 */
export function AuthCard({
  title,
  mode,
  returnTo,
  error,
  onError,
  footerPrompt,
  footerLinkLabel,
  footerLinkTo,
  footerLinkState,
  children,
}: AuthCardProps) {
  return (
    <div
      className="min-h-dvh w-full flex items-center justify-center p-3 sm:p-6 md:p-8"
      style={{ background: "var(--gradient-auth-bg)" }}
    >
      <div className="w-full max-w-[880px] md:min-h-[520px] bg-white rounded-2xl shadow-2xl shadow-neutral-900/10 overflow-hidden grid grid-cols-1 md:grid-cols-2 border border-white/60">
        {/* Left Side: Illustration Panel */}
        <div
          className="flex items-center justify-center relative overflow-hidden w-full h-40 sm:h-52 md:h-full md:min-h-[520px] p-4 md:p-0"
          style={{ background: "var(--tint-mint)" }}
        >
          <img
            src={loginImg}
            alt="Scholaris Research Illustration"
            className="w-full h-full md:h-auto object-contain select-none"
          />
        </div>

        {/* Right Side: Form */}
        <div className="p-5 sm:p-8 md:p-10 flex flex-col justify-center bg-white h-full">
          <Link to="/" className="inline-flex items-center gap-2.5 mb-5 group no-underline">
            <img src={scholarisLogo} alt="Scholaris Logo" className="w-7 h-7 object-contain" />
            <span className="font-bold text-lg text-neutral-900 tracking-tight group-hover:text-emerald-700 transition">
              Scholaris
            </span>
          </Link>

          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 mb-5">{title}</h1>

          {children}

          <SocialLoginButtons
            mode={mode}
            returnTo={returnTo}
            onError={onError}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 mt-4"
          />

          {error && (
            <div className="mt-3 w-full p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2 transition-all">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span className="leading-tight">{error}</span>
            </div>
          )}

          <p className="mt-4 text-center text-xs text-neutral-500">
            {footerPrompt}{" "}
            <Link
              to={footerLinkTo}
              state={footerLinkState}
              className="font-semibold text-neutral-900 hover:underline"
            >
              {footerLinkLabel}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete?: string;
}

/**
 * Shared password input with visibility toggle.
 */
export function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative">
      <input
        type={showPassword ? "text" : "password"}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        style={{ background: "var(--color-surface)" }}
        className={`${AUTH_INPUT_CLASS} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShowPassword((prev) => !prev)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 transition p-1"
        aria-label={showPassword ? "Hide password" : "Show password"}
      >
        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
