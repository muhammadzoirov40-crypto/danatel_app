import { useEffect, useRef, type ReactNode } from "react";
import { initPullToRefresh } from "./ptr";
import "./ptr.css";
import "../../styles/donatshop-animations.css";

export default function PullToRefresh({
  onRefresh,
  onError,
  topOffset = 56,
  disabled = false,
  scrollerRef = null,
  className = "flex min-w-0 flex-1 flex-col",
  children,
}: {
  onRefresh: () => Promise<void> | void;
  onError?: (error: unknown) => void;
  topOffset?: number;
  disabled?: boolean;
  scrollerRef?: { current: HTMLElement | null } | null;
  className?: string;
  children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const refreshRef = useRef(onRefresh);
  const errorRef = useRef(onError);
  const disabledRef = useRef(disabled);
  refreshRef.current = onRefresh;
  errorRef.current = onError;
  disabledRef.current = disabled;

  useEffect(() => {
    const controller = initPullToRefresh({
      scroller: scrollerRef?.current ?? window,
      content: contentRef.current,
      topOffset,
      onRefresh: () => refreshRef.current(),
      onError: (error) => errorRef.current?.(error),
      isDisabled: () =>
        disabledRef.current ||
        Boolean(document.querySelector('[role="dialog"], [data-ptr-disabled]')),
    });
    return () => controller.destroy();
  }, [scrollerRef, topOffset]);

  return (
    <div ref={contentRef} className={className} data-ptr-content="true">
      {children}
    </div>
  );
}
