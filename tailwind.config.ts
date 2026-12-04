import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // Every whole-number opacity, so `bg-zinc-950/88` or `border-white/12`
      // works. Tailwind only ships steps of 5, and an off-step modifier
      // generated nothing at all: the quest dialog's dark panel (`/88`) was
      // simply missing, leaving white text on snow.
      opacity: Object.fromEntries(Array.from({ length: 99 }, (_, i) => [String(i + 1), String((i + 1) / 100)])),
      fontFamily: {
        heading: ['Sora', 'sans-serif'],
        body: ['Manrope', 'sans-serif'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        glow: "hsl(var(--glow))",
        "navy-deep": "hsl(var(--navy-deep))",
        "navy-mid": "hsl(var(--navy-mid))",
        mint: "hsl(var(--mint))",
        "mint-glow": "hsl(var(--mint-glow))",
        forest: "hsl(var(--forest))",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
        "vibe-sweep": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        // `animate-fade-in` and `animate-scale-in` are used ~19 times
        // across the app. They were never defined here, so every one of
        // them was a no-op class — panels appeared with a hard cut, and
        // anything hanging cleanup off `onAnimationEnd` never fired,
        // because an undefined animation emits no animationend event.
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.94)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        // The newsroom's wire tape. Exactly -50% because the tape is the
        // dispatch list printed twice: half a loop puts the second copy
        // where the first started, which is the only translation that has
        // no seam in it.
        wire: {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "vibe-sweep": "vibe-sweep 1.15s linear infinite",
        "fade-in": "fade-in 0.28s ease-out both",
        "scale-in": "scale-in 0.32s cubic-bezier(0.22, 1, 0.36, 1) both",
        wire: "wire 90s linear infinite",
      },

    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
