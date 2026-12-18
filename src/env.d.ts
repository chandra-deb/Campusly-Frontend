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

declare module '@/uni_modules/cams-fcm' {
  export interface FcmError {
    errCode: number
    errMsg: string
  }

  export interface FcmInitOptions {
    success?: () => void
    fail?: (err: FcmError) => void
  }

  export interface FcmTokenResponse {
    token: string
  }

  export interface FcmTokenOptions {
    success?: (res: FcmTokenResponse) => void
    fail?: (err: FcmError) => void
  }

  export interface FcmDeleteOptions {
    success?: () => void
    fail?: (err: FcmError) => void
  }

  export interface FcmMessage {
    title: string
    body: string
    data: string
  }

  export type FcmPermissionStatus = 'granted' | 'denied' | 'not_required'

  export function initFcm(options: FcmInitOptions): void
  export function getFcmToken(options: FcmTokenOptions): void
  export function deleteFcmToken(options: FcmDeleteOptions): void
  export function onFcmToken(handler: (token: string) => void): void
  export function onFcmMessage(handler: (message: FcmMessage) => void): void
  export function onNotificationTap(handler: (data: string) => void): void
  export function consumePendingNotificationTap(): string | null
  export function getNotificationPermissionStatus(): FcmPermissionStatus
}
