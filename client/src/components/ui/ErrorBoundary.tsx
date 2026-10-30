import { Component, type ErrorInfo, type ReactNode } from "react";
import { EmptyState } from "./States";
import { Button } from "./Button";

type Props = { children: ReactNode; fallbackTitle?: string };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) console.error(error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <EmptyState
        title={this.props.fallbackTitle ?? "Cette application a rencontré un problème"}
        message="Vous pouvez réessayer ; si le problème persiste, rechargez la page."
        action={<Button onClick={() => this.setState({ error: null })}>Réessayer</Button>}
      />
    );
  }
}
