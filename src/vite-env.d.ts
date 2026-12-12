/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FA_PRO?: string
  readonly VITE_FA_KIT?: string
  readonly VITE_FA_SELF_HOST?: string
  readonly VITE_TLDRAW_LICENSE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}