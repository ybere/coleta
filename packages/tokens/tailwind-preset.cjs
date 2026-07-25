// Mirrors @coleta/tokens into a Tailwind preset (CJS so Vite + Metro can require it).
// Keep values in sync with src/tokens.ts (this is the bridge to Tailwind/NativeWind).
// Colors resolve through CSS variables (hsl(var(--x))) emitted by buildThemeCss() into the apps'
// entry CSS — that indirection is what lets shadcn/RNR and dark mode share this one source. Spacing,
// fontSize and borderRadius stay fixed px (only colors need the variable indirection). The anti-drift
// test (test/tokens.test.ts) guards that every key below is a `hsl(var(--<kebab>))` reference.

module.exports = {
  theme: {
    extend: {
      colors: {
        // Primitives — one per tokens.color key.
        background: 'hsl(var(--background))',
        surface: 'hsl(var(--surface))',
        surface2: 'hsl(var(--surface2))',
        foreground: 'hsl(var(--foreground))',
        muted: 'hsl(var(--muted))',
        faint: 'hsl(var(--faint))',
        border: 'hsl(var(--border))',
        border2: 'hsl(var(--border2))',
        // Brand — "verde-pasto"
        primary: 'hsl(var(--primary))',
        'primary-press': 'hsl(var(--primary-press))',
        'primary-bright': 'hsl(var(--primary-bright))',
        'primary-wash': 'hsl(var(--primary-wash))',
        'primary-ink': 'hsl(var(--primary-ink))',
        // Milk golden
        milk: 'hsl(var(--milk))',
        'milk-deep': 'hsl(var(--milk-deep))',
        // Status
        success: 'hsl(var(--success))',
        'success-wash': 'hsl(var(--success-wash))',
        warning: 'hsl(var(--warning))',
        'warning-wash': 'hsl(var(--warning-wash))',
        danger: 'hsl(var(--danger))',
        'danger-wash': 'hsl(var(--danger-wash))',
        // shadcn/RNR semantic roles — the color/foreground pairs the vendored components expect.
        card: 'hsl(var(--card))',
        'card-foreground': 'hsl(var(--card-foreground))',
        popover: 'hsl(var(--popover))',
        'popover-foreground': 'hsl(var(--popover-foreground))',
        'primary-foreground': 'hsl(var(--primary-foreground))',
        secondary: 'hsl(var(--secondary))',
        'secondary-foreground': 'hsl(var(--secondary-foreground))',
        'muted-foreground': 'hsl(var(--muted-foreground))',
        accent: 'hsl(var(--accent))',
        'accent-foreground': 'hsl(var(--accent-foreground))',
        destructive: 'hsl(var(--destructive))',
        'destructive-foreground': 'hsl(var(--destructive-foreground))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
      },
      // NOTE: these px values intentionally SHADOW Tailwind's rem-based defaults (1..7), so `p-4`
      // resolves to a fixed 16px rather than 1rem. This keeps touch targets stable for the prototype.
      spacing: {
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        5: '20px',
        6: '24px',
        7: '28px',
        tap: '56px',
      },
      // NOTE: `md` is NOT a Tailwind default size (Tailwind omits it to avoid clashing with `base`);
      // it is added here on purpose for the prototype's list-subtitle scale (`text-md`).
      fontSize: {
        xs: '11.5px',
        sm: '12.5px',
        md: '15px',
        base: '16px',
        lg: '17px',
        xl: '18px',
        '2xl': '23px',
        '3xl': '26px',
      },
      borderRadius: {
        sm: '12px',
        DEFAULT: '18px',
        lg: '26px',
        pill: '999px',
      },
    },
  },
}
