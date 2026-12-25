export {};

declare global {
  interface InputDeviceCapabilities {
    firesTouchEvents: boolean;
  }

  interface MouseEvent {
    readonly sourceCapabilities: InputDeviceCapabilities | null;
  }
}
