import { Component, type ReactNode } from "react";
import { actions, useStore } from "../state/store";
import { Button } from "../ui/controls";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** What to show instead of the message about the sketch. It has to offer its own way out. */
  fallback?: (message: string) => ReactNode;
}

interface ErrorBoundaryState {
  message: string | null;
}

/** Goes inside App, not around it: App reopens the last sketch when it mounts, which would bring the error straight back. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    const { message } = this.state;
    if (message === null) return this.props.children;
    if (this.props.fallback) return this.props.fallback(message);
    return <AppError message={message} onRecover={() => this.setState({ message: null })} />;
  }
}

interface AppErrorProps {
  message: string;
  onRecover: () => void;
}

function AppError({ message, onRecover }: AppErrorProps) {
  const id = useStore((s) => s.current?.id);

  async function retry() {
    if (id) await actions.openSketch(id);
    onRecover();
  }

  async function close() {
    await actions.closeSketch();
    onRecover();
  }

  return (
    <div className="app-error" role="alert" data-tauri-drag-region>
      <p className="app-error-title">{id ? "Tendril couldn’t show this sketch" : "Something went wrong in Tendril"}</p>
      <p className="mono">{message}</p>
      <div className="app-error-actions">
        <Button onClick={() => void retry()}>Try again</Button>
        {id && (
          <Button variant="primary" onClick={() => void close()}>
            Close sketch
          </Button>
        )}
      </div>
    </div>
  );
}
