/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        midnight: "#11121A",
        violet: "#795CFF",
        lavender: "#B7A5FF",
        coral: "#FF786B",
        softpink: "#FFB7C5",
        mint: "#82E6C1",
        background: "#F8F8FC",
        surface: "#FFFFFF",
        ink: "#20202B",
        muted: "#858595",
      },
      fontFamily: {
        jakarta: ["PlusJakartaSans_700Bold", "System"],
        inter: ["Inter_400Regular", "System"],
        manrope: ["Manrope_600SemiBold", "System"],
      },
    },
  },
  plugins: [],
};
