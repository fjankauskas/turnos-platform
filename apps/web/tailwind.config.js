/** Modo oscuro por clase: base #111827 (gray-900); tarjetas gray-800; bordes gray-700. */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: { extend: { colors: { brand: { DEFAULT: '#1c64f2', 50: '#eff6ff', 100: '#dbeafe', 500: '#3b82f6', 600: '#1c64f2', 700: '#1a56db' }, danger: '#c81e1e' } } },
  plugins: [],
};
