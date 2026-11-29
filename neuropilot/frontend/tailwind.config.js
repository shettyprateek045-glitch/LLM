/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#070b14",
          900: "#0B1120",
          800: "#111827",
          700: "#1e293b",
          600: "#334155",
        },
        brand: {
          blue: "#3b82f6",
          cyan: "#06b6d4",
          violet: "#8b5cf6",
        }
      }
    },
  },
  plugins: [],
}
