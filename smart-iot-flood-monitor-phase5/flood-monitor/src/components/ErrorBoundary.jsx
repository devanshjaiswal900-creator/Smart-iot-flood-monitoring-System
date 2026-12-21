import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

/** Keeps one broken page from blanking the whole app. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card card-pad mx-auto mt-10 max-w-lg text-center" role="alert">
        <AlertTriangle className="mx-auto text-yellow-400" size={32} />
        <h2 className="mt-3 text-lg font-bold text-white">This page hit an error</h2>
        <p className="mt-1 text-sm text-slate-400">The rest of the application is still running. Your stored data is untouched.</p>
        <pre className="mono mt-3 overflow-auto rounded-lg bg-black/40 p-2 text-left text-[11px] text-red-300">{String(this.state.error?.message || this.state.error)}</pre>
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <button className="btn" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
}
