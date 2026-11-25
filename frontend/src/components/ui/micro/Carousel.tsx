import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useReducedMotion } from "./useReducedMotion";
import "./micro.css";

export interface CarouselSlide { id: string; label: string; content?: ReactNode; color?: string }

export interface CarouselProps {
  slides: CarouselSlide[];
  autoPlay?: boolean;
  interval?: number;
  label?: string;
}

/** 36 — Snap carousel with pagination dots and keyboard navigation. */
export function Carousel({ slides, autoPlay = false, interval = 3000, label = "Carousel" }: CarouselProps) {
  const [index, setIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!autoPlay || reduced || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % slides.length), interval);
    return () => window.clearInterval(timer);
  }, [autoPlay, interval, slides.length, reduced]);

  useEffect(() => {
    const track = trackRef.current;
    const slide = track?.children[index] as HTMLElement | undefined;
    if (track && slide) track.scrollTo({ left: slide.offsetLeft, behavior: reduced ? "auto" : "smooth" });
  }, [index, reduced]);

  const go = (i: number) => setIndex((i + slides.length) % slides.length);

  return (
    <div className="mic-carousel" role="region" aria-label={label} aria-roledescription="carousel">
      <div
        ref={trackRef}
        className="mic-carousel-track"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
        }}
      >
        {slides.map((s, i) => (
          <div
            key={s.id}
            className="mic-carousel-slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}: ${s.label}`}
            style={{ background: s.color ?? ["#8b5cf6", "#2e90fa", "#ec4899"][i % 3] }}
          >
            {s.content ?? s.label}
          </div>
        ))}
      </div>
      <div className="mic-carousel-dots" role="tablist" aria-label="Slides">
        {slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={index === i}
            aria-current={index === i}
            aria-label={`Go to slide ${i + 1}`}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  );
}
export default Carousel;
