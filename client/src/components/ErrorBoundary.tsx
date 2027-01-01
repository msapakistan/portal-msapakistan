import { reportError } from "@/lib/reportError";
import { cn } from "@/lib/utils";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    reportError(error, "Page crashed");
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <div className="flex w-full max-w-lg flex-col items-center text-center">
            <AlertTriangle size={44} className="mb-5 flex-shrink-0 text-amber-500" />
            <h2 className="text-xl font-bold text-[#1B355E]">This page ran into a problem</h2>
            <p className="mt-2 text-sm leading-6 text-[#5D7086]">
              Nothing you entered was lost elsewhere in the portal. Try reloading the page. If it
              keeps happening, report it through Help and feedback and mention what you were doing.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                onClick={() => window.location.reload()}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-4 py-2",
                  "bg-primary text-primary-foreground",
                  "cursor-pointer hover:opacity-90"
                )}
              >
                <RotateCcw size={16} />
                Reload page
              </button>
              <button
                onClick={() => window.history.back()}
                className="cursor-pointer rounded-lg border border-[#D9E4E1] px-4 py-2 text-[#1B355E] hover:bg-[#F0F7F4]"
              >
                Go back
              </button>
            </div>
            {import.meta.env.DEV && this.state.error?.stack && (
              <details className="mt-6 w-full text-left">
                <summary className="cursor-pointer text-xs text-[#8A9BAE]">Technical details (development only)</summary>
                <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-3 text-xs whitespace-break-spaces text-muted-foreground">
                  {this.state.error.stack}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
