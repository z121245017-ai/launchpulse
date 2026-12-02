import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{assetsInlineLimit:1000000,chunkSizeWarningLimit:3000,modulePreload:false,cssCodeSplit:false},test:{include:['tests/**/*.test.ts']}});
