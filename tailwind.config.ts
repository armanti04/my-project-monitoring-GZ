import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["'Inter Variable'", "Inter", "system-ui", "sans-serif"] },
      colors: {
        page: "#F3F4F6",
        brand: { DEFAULT: "#1E40AF", light: "#2563EB" },
      },
      borderRadius: { card: "12px" },
    },
  },
  plugins: [],
} satisfies Config;
