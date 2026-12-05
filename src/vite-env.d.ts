/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_XAI_API_KEY?: string;
}

declare module "*.md?raw" {
  const src: string;
  export default src;
}