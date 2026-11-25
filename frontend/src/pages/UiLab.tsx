import { useState } from "react";
import type { ReactNode } from "react";
import {
  Accordion, AvatarStack, BarChart, CardFlip, Charging, Checkbox, Connecting,
  Copy, DayNight, DocPreview, DotLoader, Download, DragToSort, Equalizer,
  FloatLabel, GridList, LikeBurst, MenuClose, ModalPop, Notification, OpenFolder,
  PlayPause, ProgressBar, ProgressRing, RadioGroup, RangeSlider, RippleTap,
  SearchExpand, SendButton, Skeleton, Spinner, StarRating, Stepper, SwipeDelete,
  TabSwitch, ToastProvider, Trash, Toggle, Typing, Unlock, Upload, useToast,
  Carousel, type CarouselSlide,
} from "../components/ui/micro";

function LabCard({ index, label, children }: { index: number; label: string; children: ReactNode }) {
  return (
    <div className="mic-lab-card">
      <span className="mic-lab-index">{String(index).padStart(2, "0")}</span>
      <div className="mic-lab-stage">{children}</div>
      <span className="mic-lab-label">{label}</span>
    </div>
  );
}

const slides: CarouselSlide[] = [
  { id: "1", label: "One" },
  { id: "2", label: "Two", color: "#2e90fa" },
  { id: "3", label: "Three", color: "#ec4899" },
];

function LabGrid() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  return (
    <>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: "clamp(32px, 6vw, 56px)", fontWeight: 800, letterSpacing: "-0.03em" }}>
          The ABC <span style={{ background: "linear-gradient(90deg,#8b5cf6,#2e90fa,#ec4899)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>of UI</span>
        </h1>
        <p style={{ marginTop: 8, color: "var(--mf-text-2, #667085)" }}>42 micro-interactions &middot; 6 &times; 7</p>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <LabCard index={1} label="Toggle"><Toggle label="Notifications" /></LabCard>
        <LabCard index={2} label="Like Burst"><LikeBurst /></LabCard>
        <LabCard index={3} label="Spinner"><Spinner /></LabCard>
        <LabCard index={4} label="Progress Bar"><ProgressBar value={64} /></LabCard>
        <LabCard index={5} label="Checkbox"><Checkbox label="Agree" /></LabCard>
        <LabCard index={6} label="Radio Group"><RadioGroup options={[{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C" }]} /></LabCard>

        <LabCard index={7} label="Download"><Download /></LabCard>
        <LabCard index={8} label="Upload"><Upload /></LabCard>
        <LabCard index={9} label="Open Folder"><OpenFolder /></LabCard>
        <LabCard index={10} label="Doc Preview"><DocPreview /></LabCard>
        <LabCard index={11} label="Dot Loader"><DotLoader /></LabCard>
        <LabCard index={12} label="Skeleton"><Skeleton lines={3} /></LabCard>

        <LabCard index={13} label="Send Button"><SendButton onSend={() => toast("Message sent", "success")} /></LabCard>
        <LabCard index={14} label="Menu Close"><MenuClose /></LabCard>
        <LabCard index={15} label="Search Expand"><SearchExpand placeholder="design" /></LabCard>
        <LabCard index={16} label="Notification"><Notification count={3} /></LabCard>
        <LabCard index={17} label="Star Rating"><StarRating /></LabCard>
        <LabCard index={18} label="Range Slider"><RangeSlider defaultValue={40} /></LabCard>

        <LabCard index={19} label="Tab Switch"><TabSwitch tabs={[{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "year", label: "Year" }]} /></LabCard>
        <LabCard index={20} label="Grid / List"><GridList itemCount={4} /></LabCard>
        <LabCard index={21} label="Ripple Tap"><RippleTap /></LabCard>
        <LabCard index={22} label="Accordion"><div style={{ width: "100%" }}><Accordion title="Details">Hidden content revealed.</Accordion></div></LabCard>
        <LabCard index={23} label="Modal Pop"><button type="button" className="mic-button" onClick={() => setModalOpen(true)}>Open modal</button></LabCard>
        <LabCard index={24} label="Toast"><button type="button" className="mic-button" onClick={() => toast("Saved successfully", "success")}>Show toast</button></LabCard>

        <LabCard index={25} label="Avatar Stack"><AvatarStack avatars={[{ initials: "A" }, { initials: "B" }, { initials: "C" }]} /></LabCard>
        <LabCard index={26} label="Charging"><Charging level={78} /></LabCard>
        <LabCard index={27} label="Equalizer"><Equalizer /></LabCard>
        <LabCard index={28} label="Play / Pause"><PlayPause /></LabCard>
        <LabCard index={29} label="Stepper"><Stepper defaultValue={3} /></LabCard>
        <LabCard index={30} label="Progress Ring"><ProgressRing value={64} /></LabCard>

        <LabCard index={31} label="Card Flip"><CardFlip front="Front" back="Back" /></LabCard>
        <LabCard index={32} label="Drag to Sort"><DragToSort items={[{ id: "1", label: "First" }, { id: "2", label: "Second" }, { id: "3", label: "Third" }]} /></LabCard>
        <LabCard index={33} label="Swipe Delete"><SwipeDelete onDelete={() => toast("Deleted", "error")}>Swipe me</SwipeDelete></LabCard>
        <LabCard index={34} label="Typing"><Typing text="Hello from UI Lab" speed={70} /></LabCard>
        <LabCard index={35} label="Float Label"><FloatLabel label="Email" type="email" /></LabCard>
        <LabCard index={36} label="Carousel"><Carousel slides={slides} /></LabCard>

        <LabCard index={37} label="Connecting"><Connecting state="connected" /></LabCard>
        <LabCard index={38} label="Unlock"><Unlock /></LabCard>
        <LabCard index={39} label="Trash"><Trash onDelete={() => toast("Moved to trash", "error")} /></LabCard>
        <LabCard index={40} label="Copy"><Copy text="https://example.com/share" /></LabCard>
        <LabCard index={41} label="Day / Night"><DayNight theme={theme} onToggle={setTheme} /></LabCard>
        <LabCard index={42} label="Bar Chart"><BarChart values={[40, 75, 55, 90]} /></LabCard>
      </div>

      <ModalPop open={modalOpen} onClose={() => setModalOpen(false)} title="Modal Pop">
        <p style={{ color: "var(--mf-text-2, #667085)" }}>A modal with backdrop fade, scale-in and Escape to close.</p>
      </ModalPop>
    </>
  );
}

/** /ui-lab — interactive gallery of all 42 micro-interactions. */
export default function UiLab() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8">
      <ToastProvider>
        <LabGrid />
      </ToastProvider>
    </section>
  );
}
