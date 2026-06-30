// Mirrors @coleta/tokens into a Tailwind preset (CJS so Vite + Metro can require it).
// Keep values in sync with src/tokens.ts (this is the bridge to Tailwind/NativeWind).
// Values derived from prototype/css/app.css oklch custom properties, converted to hex.

module.exports = {
  theme: {
    extend: {
      colors: {
        // Neutrals
        background: '#f7f7f1',
        surface: '#ffffff',
        surface2: '#f7faf2',
        foreground: '#161f19',
        muted: '#626c64',
        faint: '#8c958d',
        border: '#dee3db',
        border2: '#d0d7cd',
        // Brand — "verde-pasto"
        primary: '#0d6f45',
        'primary-press': '#005d37',
        'primary-bright': '#2e9e52',
        'primary-wash': '#e1f5e4',
        'primary-ink': '#004525',
        // Milk golden
        milk: '#e6be68',
        'milk-deep': '#99732b',
        // Status
        success: '#348f4f',
        'success-wash': '#dcf7e1',
        warning: '#da8a00',
        'warning-wash': '#ffecc9',
        danger: '#d03739',
        'danger-wash': '#ffe5e1',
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
