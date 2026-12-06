import { parentPort, workerData } from 'node:worker_threads';
import { analyzeProject } from '@vesk/docs/src/analyzer';
import { buildIntelligenceArtifacts } from '@vesk/docs/src/artifacts';
import type { VeskConfig } from '@vesk/types';

interface IntelligenceWorkerData {
	projectRoot: string;
	appDir: string;
	cacheDir?: string;
	exclude?: string[];
	defaultSecurityScheme?: string;
	config: VeskConfig | undefined;
	outDir: string;
	publicDir: string;
	appPaths: string[];
}

const data = workerData as IntelligenceWorkerData;
const analyzeDelayMs = Number(process.env.VESK_INTELLIGENCE_ANALYZE_DELAY_MS);
if (Number.isFinite(analyzeDelayMs) && analyzeDelayMs > 0) {
	await new Promise((resolveDelay) => setTimeout(resolveDelay, analyzeDelayMs));
}

try {
	const intelligence = analyzeProject({
		projectRoot: data.projectRoot,
		appDir: data.appDir,
		cacheDir: data.cacheDir,
		exclude: data.exclude,
		defaultSecurityScheme: data.defaultSecurityScheme,
	});
	const artifacts = buildIntelligenceArtifacts({
		intelligence,
		config: data.config,
		outDir: data.outDir,
		projectRoot: data.projectRoot,
		environment: 'dev',
		appPaths: data.appPaths,
		publicDir: data.publicDir,
	});
	parentPort?.postMessage({ ok: true, artifacts });
} catch (error) {
	parentPort?.postMessage({
		ok: false,
		error: error instanceof Error ? (error.stack || error.message) : String(error),
	});
}
