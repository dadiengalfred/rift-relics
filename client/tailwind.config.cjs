/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Formwork, lifted: ash concrete, near-black ink, one ember signal.
      colors: {
        ash: { DEFAULT: '#bcb9b3', 2: '#aeaba5', 3: '#9f9c96' },
        plate: { DEFAULT: '#d6d3ce', ink: '#f1eeea' },
        ink: { DEFAULT: '#111114', 2: '#2a2926', muted: '#3d3a35' },
        ember: { DEFAULT: '#f65311', deep: '#a72900', focus: '#8c2000' },
        // legacy names, remapped so untouched screens lose the purple too
        siteblack: '#111114',
        siteDimBlack: '#2a2926',
        siteViolet: '#f65311',
        siteWhite: '#3d3a35',
      },
      boxShadow: {
        cast: '6px 6px 0 #111114',
        'cast-sm': '4px 4px 0 #111114',
        press: '0 3px 0 #a72900',
        well: 'inset 0 2px 3px rgba(17,17,20,0.3)',
      },
      backgroundImage: {
        void: "url('/src/assets/background/void.jpg')",
        forge: "url('/src/assets/background/forge.jpg')",
        frost: "url('/src/assets/background/frost.jpg')",
        grove: "url('/src/assets/background/grove.jpg')",
      },
      fontFamily: {
        rajdhani: ['Archivo', 'ui-sans-serif', 'sans-serif'],
        cinzel: ['Oswald', 'ui-sans-serif', 'sans-serif'],
        display: ['Oswald', 'ui-sans-serif', 'sans-serif'],
        body: ['Archivo', 'ui-sans-serif', 'sans-serif'],
        figure: ['"Archivo Narrow"', 'ui-sans-serif', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
