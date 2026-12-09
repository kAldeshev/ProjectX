// The desktop and browser builds never scan: the computer is the one showing the QR code.
export interface QrScannerProps {
  visible: boolean;
  onScanned: (data: string) => void;
  onClose: () => void;
}

export function QrScanner(_props: QrScannerProps) {
  return null;
}
