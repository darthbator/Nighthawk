import { defineConfig } from 'vite';
// stamped onto every data file, so a new release never mixes with a visitor's cached old one
export default defineConfig({ define: { __V__: JSON.stringify(Date.now().toString(36)) } });
