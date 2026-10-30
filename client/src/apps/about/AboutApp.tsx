import type { ReactNode } from "react";
import { m } from "framer-motion";
import { Mail } from "lucide-react";
import { useScrollReveal } from "@/animations";
import { profile } from "@/content/profile";
import { Badge, Button } from "@/components/ui";
import { useWindowsStore } from "@/store/windows";
import { AppScroll } from "../shared/AppScroll";
import { Avatar } from "../shared/Avatar";
import { SocialLinks } from "../shared/SocialLinks";

/** Bloc qui apparaît au défilement (preset scrollReveal, coupé en reduced-motion). */
function Reveal({ index, className, children }: { index: number; className?: string; children: ReactNode }) {
  const reveal = useScrollReveal(index);
  return (
    <m.div {...reveal} className={className}>
      {children}
    </m.div>
  );
}

export default function AboutApp() {
  const open = useWindowsStore((s) => s.open);
  return (
    <AppScroll>
      <div className="mx-auto max-w-xl px-7 pt-8 pb-20 text-center" data-testid="about-app">
        <Avatar size={112} className="mx-auto shadow-[0_20px_40px_-12px_rgb(0_0_0/0.6)]" />
        <h1 className="mt-4 text-[24px] font-bold tracking-tight text-white">{profile.name}</h1>
        <p className="mt-0.5 text-[14px] text-white/60">{profile.subtitle}</p>
        {profile.available && (
          <Badge tone="success" className="mt-3">
            <span className="h-1.5 w-1.5 rounded-full bg-available" /> {profile.availabilityLabel}
          </Badge>
        )}

        <Reveal index={0}>
          <p className="mt-6 text-left text-[14px] leading-relaxed text-white/75">{profile.bio}</p>
        </Reveal>

        <Reveal index={1} className="mt-6 grid grid-cols-3 gap-2">
          {profile.expertise.map((item) => (
            <div
              key={item.title}
              className={
                item.primary
                  ? "rounded-xl bg-mac-blue/20 px-3 py-3 ring-1 ring-mac-blue/40"
                  : "rounded-xl bg-white/[0.05] px-3 py-3 hairline"
              }
            >
              <p className="text-[13px] font-semibold text-white">{item.title}</p>
              {item.description && <p className="mt-0.5 text-[11.5px] text-accent-soft">{item.description}</p>}
            </div>
          ))}
        </Reveal>

        <Reveal index={2}>
          <pre
            tabIndex={0}
            aria-label="Extrait de code"
            className="mt-6 overflow-x-auto focus-visible:outline-2 focus-visible:outline-mac-blue rounded-xl bg-[#1b1f2a] p-4 text-left font-mono text-[12.5px] leading-relaxed text-[#c7d2fe] hairline"
          >
            <code>{profile.codeSnippet}</code>
          </pre>
        </Reveal>

        <Reveal index={3} className="mt-7 text-left">
          <h2 className="text-[12px] font-semibold tracking-wide text-white/60 uppercase">Questions fréquentes</h2>
          <div className="mt-2 divide-y divide-white/[0.07] rounded-xl bg-white/[0.04] hairline">
            {profile.faq.map((entry) => (
              <details key={entry.question} className="group px-4 py-3">
                <summary className="cursor-pointer list-none text-[13.5px] font-medium text-white/90 marker:hidden">
                  <span className="mr-2 inline-block text-white/60 transition-transform group-open:rotate-90">›</span>
                  {entry.question}
                </summary>
                <p className="mt-2 pl-4 text-[13px] leading-relaxed text-white/65">{entry.answer}</p>
              </details>
            ))}
          </div>
        </Reveal>

        <div className="mt-7 flex flex-col items-center gap-4">
          <Button variant="primary" icon={<Mail size={14} />} onClick={() => open("contact")}>
            Me contacter
          </Button>
          <SocialLinks className="justify-center" />
        </div>
      </div>
    </AppScroll>
  );
}
