import { defineConfig, preset } from '@vesk/compiler'
import tailwindcss from '@vesk/plugin-tailwind'

export default defineConfig({
  appDir: './app',
  outDir: '.vesk',
  publicDir: './public',
  security: preset('production'),
  docs: { dev: false, prod: false },
  logs: false,
  plugins: [tailwindcss({ entry: 'app/global.css', appDir: 'app' })],
  ssg: {},
})
