// The page's own background, light and dark, for the places that can't read a CSS variable: the
// manifest and <meta name="theme-color">. PR 7h.
//
// Copies of --c-bg in src/app/tokens.css; src/test/built/installable.built.ts fails when they differ.

export const THEME_COLOR = { light: "#FFFFFF", dark: "#121317" } as const;
