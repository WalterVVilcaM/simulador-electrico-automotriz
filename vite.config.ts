import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: funciona en GitHub Pages y abriendo la carpeta dist localmente con un servidor simple
export default defineConfig({ plugins: [react()], base: './' });
