window.addEventListener('error', (e) => {
  document.body.innerHTML = `<pre style="color:red;padding:32px;white-space:pre-wrap">${e.message}\n\n${e.error?.stack ?? ''}</pre>`;
});
window.addEventListener('unhandledrejection', (e) => {
  document.body.innerHTML = `<pre style="color:red;padding:32px;white-space:pre-wrap">Promise rejeitada: ${e.reason?.message ?? e.reason}\n\n${e.reason?.stack ?? ''}</pre>`;
});

import {StrictMode, Component, ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

document.title = 'Relatório de Viagem';

class ErrorBoundary extends Component<{children: ReactNode}, {error: Error | null}> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{padding: 32, fontFamily: 'monospace', color: '#c00'}}>
          <h2>Erro na aplicação:</h2>
          <pre style={{whiteSpace: 'pre-wrap'}}>{(this.state.error as Error).message}</pre>
          <pre style={{whiteSpace: 'pre-wrap', fontSize: 12, color: '#888'}}>{(this.state.error as Error).stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
