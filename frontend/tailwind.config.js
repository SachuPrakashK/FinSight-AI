/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ["./index.html", "./src/**/*.{ts,tsx}"] },
  theme: { extend: { colors: { brand: "var(--color-brand)" } } },
  plugins: [],
};
