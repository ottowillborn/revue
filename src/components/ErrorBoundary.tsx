import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

interface Props {
  children: ReactNode;
  onReset?: () => void;
  /** What is shown; going somewhere else clears the error. */
  page?: string;
  /** Shows nothing instead, for extras the page can do without. */
  quiet?: boolean;
}

/** Last line of defence: a render error shows a way back instead of a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('ReVue crashed:', error);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.page !== this.props.page) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Something went wrong on this page.</h1>
        <p className="mt-2 text-sm text-ink-300">{this.state.error.message}</p>
        <button
          type="button"
          className="mt-6 rounded-lg bg-ember px-4 py-2 font-medium text-ink-950"
          onClick={() => {
            this.setState({ error: null });
            this.props.onReset?.();
          }}
        >
          Start over
        </button>
      </div>
    );
  }
}
