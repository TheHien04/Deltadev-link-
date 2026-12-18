module.exports = {
  content: [
    './index.html',
    './admin.html',
    './track-order.html',
    './src/js/**/*.js'
  ],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#A82135', dark: '#861A2A', light: '#C75668' },
        secondary: { DEFAULT: '#382B25', light: '#544238' },
        accent: { DEFAULT: '#F39C12', light: '#F1C40F' },
        success: '#166534',
        warning: '#B45309',
        danger: '#B42318',
        info: '#1D4ED8'
      },
      fontFamily: {
        sans: ['Nunito Sans', 'sans-serif'],
        display: ['Rubik', 'sans-serif']
      },
      spacing: {
        128: '32rem',
        144: '36rem'
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'bounce-slow': 'bounce 2s infinite'
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-20px)' }
        }
      }
    }
  }
};
