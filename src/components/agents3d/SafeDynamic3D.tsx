"use client";

import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

export async function loadChunkWithRetry<T>(
  loader: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await loader();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        const delayMs = 350 * (attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

type BoundaryProps = {
  fallback: (reset: () => void) => ReactNode;
  onReset: () => void;
  children: ReactNode;
};

type BoundaryState = {
  hasError: boolean;
};

export class ChunkErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Handled via fallback UI so transient chunk or WebGL issues never crash the workspace.
  }

  private handleReset = () => {
    this.setState({ hasError: false });
    this.props.onReset();
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.handleReset);
    }
    return this.props.children;
  }
}

function createLazy3D<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>
) {
  return lazy(() => loadChunkWithRetry(loader, 2));
}

export function SafeLazy3D<P extends object>({
  loader,
  loading,
  errorFallback,
  componentProps,
}: {
  loader: () => Promise<{ default: ComponentType<P> }>;
  loading: ReactNode;
  errorFallback: (retry: () => void) => ReactNode;
  componentProps: P;
}) {
  const [mounted, setMounted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [LazyCanvas, setLazyCanvas] = useState(() => createLazy3D(loader));

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <>{loading}</>;
  }

  const triggerRetry = () => {
    setLazyCanvas(createLazy3D(loader));
    setAttempt((prev) => prev + 1);
  };

  return (
    <ChunkErrorBoundary
      key={attempt}
      onReset={triggerRetry}
      fallback={() => errorFallback(triggerRetry)}
    >
      <Suspense fallback={loading}>
        <LazyCanvas {...componentProps} />
      </Suspense>
    </ChunkErrorBoundary>
  );
}
