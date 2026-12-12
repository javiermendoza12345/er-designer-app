import { Component, type ReactNode } from 'react';
import { forgetOpenProject } from './io';

/** Keeps a failure from leaving a blank page: offers to reload, or to start without the open diagram. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h2>El editor tuvo un problema</h2>
        <p>Tu trabajo sigue guardado en Archivo → Proyectos recientes.</p>
        <p className="hint">{this.state.error.message}</p>
        <button className="primary" onClick={() => location.reload()}>
          Recargar
        </button>{' '}
        <button
          onClick={() => {
            forgetOpenProject();
            location.reload();
          }}
        >
          Empezar con otro diagrama
        </button>
      </div>
    );
  }
}
