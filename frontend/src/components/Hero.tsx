import Button from "./Button";
import scholarisLogo from "../images/Scholaris_logo.png";

export default function Hero() {
  return (
    <section
      className="w-full pt-8 sm:pt-14 md:pt-20 pb-12 sm:pb-16 md:pb-24 px-4 sm:px-6 md:px-12 flex flex-col items-center text-center bg-transparent"
      aria-label="Hero Section"
    >
      <div className="max-w-[var(--container-max-width)] w-full mx-auto flex flex-col items-center">
        {/* Large Logo Emblem + Wordmark */}
        <div className="flex items-center gap-2.5 sm:gap-3 select-none mb-6 sm:mb-10">
          <img
            src={scholarisLogo}
            alt="Scholaris Logo Emblem"
            width={64}
            height={64}
            className="w-10 h-10 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain"
          />
          <span className="font-sans-ui font-bold text-2xl sm:text-4xl md:text-5xl tracking-compact text-black">
            Scholaris
          </span>
        </div>

        {/* Display Headline */}
        <h1
          className="font-serif-heading font-semibold text-black tracking-compact leading-[1.15] max-w-4xl"
          style={{
            fontSize: "clamp(1.75rem, 5vw, 3.75rem)",
          }}
        >
          Autonomous literature reviews,
          <br className="hidden sm:inline" /> built for researchers
        </h1>

        {/* Sub-headline */}
        <p className="font-sans-ui text-sm sm:text-lg md:text-xl mt-4 sm:mt-6 max-w-2xl leading-relaxed tracking-compact text-neutral-600 px-1">
          Automate paper discovery, detect methodological contradictions, and
          chat securely with your literature
        </p>

        {/* Primary CTA */}
        <div className="mt-7 sm:mt-10 w-full sm:w-auto">
          <Button
            to="/dashboard?tab=research"
            ariaLabel="Get Started Now — navigate to research"
            className="w-full sm:w-auto text-base sm:text-lg px-6 sm:px-8 py-3.5 sm:py-4 font-semibold tracking-compact rounded-lg shadow-lg shadow-black/25 hover:shadow-xl hover:shadow-black/35"
          >
            Get Started Now →
          </Button>
        </div>
      </div>
    </section>
  );
}
