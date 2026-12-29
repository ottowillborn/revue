import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Last line of defence: a render error shows a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Postmortem crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Something went wrong in the review.</h1>
        <p className="mt-2 text-sm text-ink-300">{this.state.error.message}</p>
        <button
          type="button"
          className="mt-6 rounded-lg bg-ember px-4 py-2 font-medium text-ink-950"
          onClick={() => {
            this.setState({ error: null });
            this.props.onReset();
          }}
        >
          Start over
        </button>
      </div>
    );
  }
}
