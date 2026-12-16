import {fileURLToPath} from 'node:url';
import base from '../../playwright.config.ts';
const baseURL='http://127.0.0.1:43861';
export default {
 ...base,fullyParallel:false,workers:1,testDir:process.env.SUDOKU_COVERAGE_CASES,outputDir:process.env.SUDOKU_COVERAGE_OUTPUT,
 webServer:{cwd:fileURLToPath(new URL('../../',import.meta.url)),
  command:'node node_modules/vite/bin/vite.js --config .github/coverage/vite.config.mjs',
  url:baseURL+'/.vite-entry/index.html',reuseExistingServer:false},
 use:{...base.use,baseURL,browserName:'chromium',...(process.env.COVERAGE_LOCAL_SANDBOX==='1'?{
  launchOptions:{...base.use?.launchOptions,chromiumSandbox:true},trace:'off',screenshot:'off'
 }:{})},
 projects:base.projects?.map(project=>({...project,use:{...project.use,baseURL}})),
};
