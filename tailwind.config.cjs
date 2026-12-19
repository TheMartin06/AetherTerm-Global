/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./*.html",
    "./**/*.js",
    "!./node_modules/**",
    "!./.git/**"
  ],
  // Ignore false positives from JavaScript negation checks such as if (!container).
  blocklist: ["!container", "!table", "!grid", "!ring"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"]
      },
      colors: {
        term: {
          bg: "#121210",
          panel: "#181715",
          card: "#1f1e1b",
          elevated: "#272521",
          border: "#2f2d28",
          accent: "#d49b42",
          gold: "#d49b42",
          silver: "#a69f93"
        }
      }
    }
  },
  plugins: []
};
