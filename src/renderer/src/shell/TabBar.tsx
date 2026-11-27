import { useEffect, useRef } from 'react'
import { tabKey, tabTitle, type Tabs } from '../tabs'

/** One tab per open place. Click to switch, the cross or a middle click to close. */
export function TabBar(props: { tabs: Tabs; today: string; onSelect(i: number): void; onClose(i: number): void }): JSX.Element {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current?.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [props.tabs.active, props.tabs.tabs.length])
  return (
    <div className="tab-bar" ref={strip} data-testid="tab-bar">
      {props.tabs.tabs.map((route, i) => (
        <div
          key={tabKey(route)}
          className={`tab ${i === props.tabs.active ? 'active' : ''} tab-${route.screen}`}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault()
              props.onClose(i)
            }
          }}
          onClick={() => props.onSelect(i)}
          title={route.screen === 'note' ? route.rel : undefined}
          data-testid="tab"
        >
          <span className="tab-title">{tabTitle(route, props.today)}</span>
          <button
            className="tab-close"
            aria-label="Close tab"
            onClick={(e) => {
              e.stopPropagation()
              props.onClose(i)
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
