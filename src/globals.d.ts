export {};

declare global {
  // Non-standard InputDeviceCapabilities API (Chrome/Android)
  interface InputDeviceCapabilities {
    firesTouchEvents: boolean;
  }

  interface MouseEvent {
    readonly sourceCapabilities: InputDeviceCapabilities | null;
  }
}
