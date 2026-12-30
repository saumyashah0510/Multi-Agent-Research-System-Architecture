import { useState, useRef, useEffect } from "react";
import { Pause, Play } from "lucide-react";
import Button from "./Button";
import scholarisLogo from "../images/Scholaris_logo.png";
import { PROMO_VIDEO_CONFIG } from "../config/media";

export default function Hero() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [hasVideoError, setHasVideoError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const saveData = Boolean(
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    );

    const tryAutoPlay = () => {
      if (saveData) {
        video.removeAttribute("autoplay");
        video.pause();
        setIsPlaying(false);
        return;
      }
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
    };

    if (typeof window.matchMedia !== "function") {
      tryAutoPlay();
      return;
    }

    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const syncReducedMotion = (prefersReducedMotion: boolean) => {
      if (prefersReducedMotion || saveData) {
        video.removeAttribute("autoplay");
        video.pause();
        setIsPlaying(false);
      } else {
        tryAutoPlay();
      }
    };

    syncReducedMotion(reducedMotionQuery.matches);
    const handleMotionChange = (event: MediaQueryListEvent) => {
      syncReducedMotion(event.matches);
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);
    return () => {
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section
      className="w-full max-w-[var(--container-max-width)] mx-auto px-4 sm:px-6 md:px-12 pt-8 sm:pt-10 pb-8 sm:pb-12 md:pb-14 flex flex-col items-center text-center bg-transparent"
      aria-label="Hero Section"
    >
      {/* Hero Copy & Primary CTA */}
      <div className="w-full max-w-3xl mx-auto flex flex-col items-center justify-center md:min-h-[59dvh]">
        {/* Logo Emblem + Wordmark */}
        <div className="flex items-center gap-2.5 sm:gap-3 select-none mb-5 sm:mb-7">
          <img
            src={scholarisLogo}
            alt="Scholaris Logo Emblem"
            width={56}
            height={56}
            className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 object-contain"
          />
          <span className="font-sans-ui font-bold text-2xl sm:text-4xl md:text-[2.75rem] tracking-compact text-black">
            Scholaris
          </span>
        </div>

        {/* Display Headline */}
        <h1
          className="font-serif-heading font-semibold text-black tracking-compact leading-[1.12]"
          style={{
            fontSize: "clamp(1.85rem, 4.4vw, 3.35rem)",
          }}
        >
          <span className="md:whitespace-nowrap">Autonomous literature reviews,</span>
          <br className="hidden md:inline" /> built for researchers
        </h1>

        {/* Sub-headline */}
        <p className="font-sans-ui text-sm sm:text-lg md:text-xl mt-4 sm:mt-5 max-w-2xl leading-relaxed tracking-compact text-neutral-700 px-1">
          Automate paper discovery, detect methodological contradictions, and
          chat securely with your literature
        </p>

        {/* Primary CTA */}
        <div className="mt-6 sm:mt-8 w-full sm:w-auto">
          <Button
            to="/dashboard?tab=research"
            ariaLabel="Get Started Now — navigate to research"
            className="w-full sm:w-auto text-base sm:text-lg px-7 sm:px-8 py-3.5 sm:py-4 font-semibold tracking-compact rounded-lg shadow-lg shadow-black/25 hover:shadow-xl hover:shadow-black/35"
          >
            Get Started Now →
          </Button>
        </div>
      </div>

      {/* Centered 7:5 Promo Video (~68% of FeatureCard width, peeking ~35-40% above the fold) */}
      <div className="w-full max-w-[750px] mx-auto mt-8 sm:mt-10">
        <div className="w-full aspect-[7/5] rounded-[var(--radius-lg)] p-1.5 sm:p-2 bg-white border border-black/15 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.22),0_4px_12px_rgba(0,0,0,0.08)]">
          <div className="relative w-full h-full rounded-[10px] overflow-hidden border border-black/10 bg-white">
            {hasVideoError ? (
              <img
                src={PROMO_VIDEO_CONFIG.poster}
                alt="Scholaris product walkthrough preview"
                width={PROMO_VIDEO_CONFIG.width}
                height={PROMO_VIDEO_CONFIG.height}
                decoding="async"
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  src={PROMO_VIDEO_CONFIG.src}
                  poster={PROMO_VIDEO_CONFIG.poster}
                  width={PROMO_VIDEO_CONFIG.width}
                  height={PROMO_VIDEO_CONFIG.height}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onError={() => setHasVideoError(true)}
                  aria-label="Scholaris product walkthrough video"
                  className="w-full h-full object-cover bg-white"
                />
                <button
                  type="button"
                  onClick={togglePlayback}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/85 hover:bg-black text-white text-xs font-medium tracking-compact border border-white/15 shadow-md transition-all duration-150 hover:scale-105 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 absolute bottom-3 right-3 sm:bottom-4 sm:right-4"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                      <span>Pause</span>
                      <span className="sr-only"> demo video</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                      <span>Play</span>
                      <span className="sr-only"> demo video</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
