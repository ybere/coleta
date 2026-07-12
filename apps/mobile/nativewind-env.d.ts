/// <reference types="nativewind/types" />

// Metro/NativeWind resolve `import './global.css'` for its side effect (it registers the Tailwind styles).
// TypeScript 7 rejects a side-effect import with no declaration, and unlike web there is no `vite/client`
// here to declare it — so declare the module Metro already knows how to resolve.
declare module '*.css' {}
