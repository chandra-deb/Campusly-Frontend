/// <reference types="vite/client" />

declare module '*.vue' {
  import { DefineComponent } from 'vue'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/ban-types
  const component: DefineComponent<{}, {}, any>
  export default component
}

declare module '@/uni_modules/cams-qr-scanner' {
  export interface NativeCameraScanSuccess {
    result: string
    resolution?: string
  }

  export interface NativeCameraScanFail {
    errCode: number
    errMsg: string
  }

  export interface NativeCameraScanOptions {
    hint?: string
    success?: (res: NativeCameraScanSuccess) => void
    fail?: (err: NativeCameraScanFail) => void
    complete?: () => void
  }

  export function openNativeQrScanner(options: NativeCameraScanOptions): void
}
