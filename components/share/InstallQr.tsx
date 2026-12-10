'use client'

import { QRCodeSVG } from 'qrcode.react'

/** QR code to the app download page (client-only: the QR library uses hooks). */
export default function InstallQr({ url, size = 112 }: { url: string; size?: number }) {
  return <QRCodeSVG value={url} size={size} bgColor="#f0ece4" fgColor="#080808" level="M" title="Kod QR do pobrania aplikacji RepTrack" />
}
