import { Component, type ReactNode } from 'react'

// 화면 하나가 잘못되어도 하얀 화면이 되지 않게 — 안내와 「다시 불러오기」
export class Boundary extends Component<{ children: ReactNode; resetKey?: string }, { err: boolean }> {
  state = { err: false }
  static getDerivedStateFromError() { return { err: true } }
  componentDidUpdate(prev: { resetKey?: string }) { if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: false }) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="empty" role="alert" style={{ padding: '48px 16px' }}>
        <b>문제가 생겼습니다</b><span>잠시 뒤 다시 시도하시길 바랍니다. 같은 문제가 이어지면 hello@galog.kr 로 알려 주시길 바랍니다.</span>
        <button className="btn-line" onClick={() => window.location.reload()}>다시 불러오기</button>
      </div>
    )
  }
}
