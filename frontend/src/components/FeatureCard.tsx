import React from "react";
import { cn } from "../lib/utils";

export interface FeatureCardProps {
  id?: string;
  heading: string;
  subheading: string;
  description: string;
  image: string;
  imageAlt?: string;
  imagePosition?: "left" | "right";
  tint: "mint" | "lavender" | "sky";
  priority?: boolean;
  className?: string;
}

export default function FeatureCard({
  id,
  heading,
  subheading,
  description,
  image,
  imageAlt = "Feature illustration",
  imagePosition = "right",
  tint,
  priority = false,
  className = "",
}: FeatureCardProps) {
  const gradientMap: Record<"mint" | "lavender" | "sky", string> = {
    mint: "var(--gradient-card-mint)",
    lavender: "var(--gradient-card-lavender)",
    sky: "var(--gradient-card-sky)",
  };

  const cardStyle: React.CSSProperties = {
    background: gradientMap[tint],
    borderRadius: "var(--radius-lg)",
    boxShadow: "var(--shadow-card)",
    overflow: "hidden",
  };

  const textBlock = (
    <div className="flex-1 flex flex-col justify-center max-w-xl">
      <h2
        className="font-serif-heading font-semibold text-2xl sm:text-3xl md:text-4xl tracking-compact leading-tight"
        style={{ color: "var(--color-text-primary)" }}
      >
        {heading}
      </h2>
      <h3
        className="font-sans-ui font-medium text-lg sm:text-xl md:text-2xl mt-3 md:mt-4 leading-snug tracking-compact"
        style={{ color: "var(--color-text-primary)" }}
      >
        {subheading}
      </h3>
      <p className="font-sans-ui text-sm sm:text-base mt-3 md:mt-4 leading-relaxed tracking-compact text-neutral-800">
        {description}
      </p>
    </div>
  );

  const imageBlock = (
    <div className="flex items-center justify-center w-full h-full">
      <img
        src={image}
        alt={imageAlt}
        width={270}
        height={270}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        style={{ borderRadius: "var(--radius-lg)", aspectRatio: "1 / 1" }}
        className="aspect-square w-full max-w-[200px] sm:max-w-[240px] md:max-w-[270px] h-auto max-h-[286px] object-cover transition-transform duration-300 hover:scale-[1.02] shadow-sm shrink-0"
      />
    </div>
  );

  const isImageLeft = imagePosition === "left";

  return (
    <section
      id={id}
      style={cardStyle}
      className={cn(
        "w-full min-h-[300px] lg:min-h-[350px] p-5 sm:p-6 md:p-8 flex flex-col md:flex-row gap-5 md:gap-8 items-center justify-between transition-all duration-300 hover:-translate-y-1 hover:shadow-lg",
        className
      )}
    >
      {/* On mobile: image is stacked first. On tablet/desktop (md): order is dictated by imagePosition */}
      <div
        className={cn(
          "order-1 w-full md:w-1/2 flex justify-center items-center",
          isImageLeft ? "md:order-1" : "md:order-2"
        )}
      >
        {imageBlock}
      </div>
      <div
        className={cn(
          "order-2 w-full md:w-1/2",
          isImageLeft ? "md:order-2" : "md:order-1"
        )}
      >
        {textBlock}
      </div>
    </section>
  );
}
