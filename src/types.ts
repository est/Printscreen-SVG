export type Scope = 'page' | 'region';

export interface CaptureOptions {
  scope: Scope;
  inlineImages: boolean;
  includeFloating: boolean;
  preloadLazy: boolean;
  includeBackground: boolean;
  includeMetadata: boolean;
}

export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WarningCode =
  | 'unresolvedImages'
  | 'linkedImages'
  | 'unsupported'
  | 'unloadedImages';

export interface CaptureWarning {
  code: WarningCode;
  count?: number;
  items?: string[];
}

export interface CaptureResult {
  svg: string;
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
  durationMs: number;
  warnings: CaptureWarning[];
  filename: string;
}

export type CapturePhase = 'preparing' | 'lazy' | 'capturing' | 'inlining';

export interface CaptureHooks {
  progress(phase: CapturePhase): void;
  /** Remove any UI owned by the caller from the DOM before the sync DOM read. */
  detach(): void | Promise<void>;
  /** Put UI back once the DOM tree has been read. */
  attach(): void;
}
