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
          950: "#e0f2fe",
          900: "#f0f9ff",
          800: "#dbeafe",
          700: "#bae6fd",
          600: "#7dd3fc",
        },
        brand: {
          blue: "#0284c7",
          cyan: "#0ea5e9",
          violet: "#38bdf8",
        }
      }
    },
  },
  plugins: [],
}
