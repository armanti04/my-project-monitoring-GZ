import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["'Inter Variable'", "Inter", "system-ui", "sans-serif"] },
      colors: {
        page: "#F3F4F6",
        // Цвета логотипа «Сапа Телеком»: ночной фон и электрический синий.
        brand: { DEFAULT: "#0B33C9", light: "#1F5BFF", night: "#050A1F", deep: "#0A1640" },
      },
      borderRadius: { card: "12px" },
    },
  },
  plugins: [],
} satisfies Config;
