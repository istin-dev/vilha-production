import {fileURLToPath} from 'node:url';
export default {resolve:{alias:{vitest:fileURLToPath(new URL('../../apps/api/node_modules/vitest/dist/index.js',import.meta.url))}},test:{environment:'node',include:['security-audit/2026-10-30/*.test.ts'],fileParallelism:false,testTimeout:15000}};
