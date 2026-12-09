import { defineConfig, preset } from '@vesk/compiler'
import tailwindcss from '@vesk/plugin-tailwind'

export default defineConfig({
	appDir: './app',
	outDir: '.vesk',
	publicDir: './public',
	// security: 'strict',                // preset string ("strict"|"minimal"|"off")
	// security: preset('production'),     // environment preset
	security: preset('production', {       // preset + overrides
		trustProxy: true,                   // set to true if behind nginx/Cloudflare
		// rateLimit: { windowMs: 60000, max: 100 },
		// cors: { origin: ['https://app.example.com'] },
	}),
	docs: {
		dev: true,
		prod: false,
		auth: {
			credentials: 'omit',
			session: {
				source: 'localStorage',
				key: 'accessToken',
				scheme: 'bearerAuth',
			},
		},
	},
	logs: true,
	plugins: [
		tailwindcss({ entry: 'app/global.css', appDir: 'app' }),
	],
	ssg: {},
});
