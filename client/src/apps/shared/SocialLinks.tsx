import { profile } from "@/content/profile";
import { socialIcons } from "@/components/ui/BrandIcons";
import { cn } from "@/components/ui";
import { externalLinkProps } from "@/lib/openUrl";

export function SocialLinks({ className, variant = "pill" }: { className?: string; variant?: "pill" | "icon" }) {
  return (
    <ul className={cn("flex flex-wrap gap-2", className)} aria-label="Réseaux">
      {profile.socials.map((social) => {
        const Icon = socialIcons[social.id];
        return (
          <li key={social.id}>
            <a
              {...externalLinkProps(social.url, social.label)}
              data-testid={`social-${social.id}`}
              className={cn(
                "inline-flex items-center gap-2 rounded-full [[data-mobile-screen]_&]:min-h-11 [[data-mobile-screen]_&]:min-w-11 bg-white/[0.07] text-[13px] text-white/80 hairline transition-colors hover:bg-white/[0.14] hover:text-white",
                variant === "pill" ? "px-3.5 py-1.5" : "p-2.5",
              )}
            >
              <Icon size={15} />
              {variant === "pill" && social.label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
