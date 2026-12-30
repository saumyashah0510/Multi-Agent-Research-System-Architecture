import React from "react";
import { Link } from "react-router-dom";
import { cn } from "../lib/utils";

export interface ButtonProps {
  children: React.ReactNode;
  to?: string;
  href?: string;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
  radius?: "sm" | "lg" | "pill";
  type?: "button" | "submit" | "reset";
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
  ariaLabel?: string;
  target?: string;
  rel?: string;
}

export default function Button({
  children,
  to,
  href,
  onClick,
  className = "",
  style,
  radius = "sm",
  type = "button",
  icon,
  iconPosition = "left",
  ariaLabel,
  target,
  rel,
}: ButtonProps) {
  const radiusMap: Record<"sm" | "lg" | "pill", string> = {
    sm: "var(--radius-sm)",
    lg: "var(--radius-lg)",
    pill: "var(--radius-pill)",
  };

  const buttonStyle: React.CSSProperties = {
    backgroundColor: "var(--color-button-primary)",
    color: "var(--color-button-primary-text)",
    borderRadius: radiusMap[radius],
    fontFamily: "var(--font-sans)",
    letterSpacing: "var(--tracking-compact)",
    boxShadow: "var(--shadow-button)",
    transition:
      "box-shadow var(--duration-fast) var(--ease-standard), background-color var(--duration-fast) var(--ease-standard), transform var(--duration-fast) var(--ease-standard)",
    ...style,
  };

  const content = (
    <>
      {icon && iconPosition === "left" && (
        <span className="inline-flex items-center mr-2">{icon}</span>
      )}
      <span className="font-medium tracking-compact leading-none">
        {children}
      </span>
      {icon && iconPosition === "right" && (
        <span className="inline-flex items-center ml-2">{icon}</span>
      )}
    </>
  );

  const baseClasses = cn(
    "inline-flex items-center justify-center cursor-pointer select-none no-underline outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 tracking-compact transition-all duration-150 hover:scale-[1.02] active:scale-[0.98] px-4 py-2 text-sm sm:text-base",
    className
  );

  if (to) {
    return (
      <div
        className={cn("inline-block", className.includes("w-full") && "w-full sm:w-auto")}
      >
        <Link
          to={to}
          className={baseClasses}
          style={buttonStyle}
          aria-label={ariaLabel}
        >
          {content}
        </Link>
      </div>
    );
  }

  if (href) {
    return (
      <a
        href={href}
        target={target}
        rel={rel ?? (target === "_blank" ? "noopener noreferrer" : undefined)}
        className={baseClasses}
        style={buttonStyle}
        aria-label={ariaLabel}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      className={baseClasses}
      style={buttonStyle}
      aria-label={ariaLabel}
    >
      {content}
    </button>
  );
}
