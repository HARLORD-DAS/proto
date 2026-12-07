import React from 'react';
import { Eye, EyeOff, RefreshCw, Trash2, X } from 'lucide-react';
import { COMPONENT_SPECS, ComponentId } from '../data/components';

interface ComponentInspectorProps {
  componentId: ComponentId;
  isIsolated: boolean;
  stripInserted: boolean;
  onToggleIsolate: () => void;
  onToggleStrip: () => void;
  onReplaceStrip: () => void;
  onClose: () => void;
}

export const ComponentInspector: React.FC<ComponentInspectorProps> = ({
  componentId,
  isIsolated,
  stripInserted,
  onToggleIsolate,
  onToggleStrip,
  onReplaceStrip,
  onClose,
}) => {
  const spec = COMPONENT_SPECS[componentId];
  const isStripRelated =
    componentId === 'disposable-strip' ||
    componentId === 'sample-region' ||
    componentId === 'reaction-region';

  return (
    <aside className="inspector-panel" aria-label="Component inspection panel">
      <div className="panel-header">
        <div>
          <div className="panel-eyebrow">{spec.subsystem}</div>
          <h2 className="panel-title">{spec.name}</h2>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          onClick={onClose}
          title="Close inspection panel"
          aria-label="Close inspection panel"
        >
          <X size={16} />
        </button>
      </div>

      <div className="panel-actions-row">
        <button
          type="button"
          className={`btn-secondary ${isIsolated ? 'active-navy' : ''}`}
          onClick={onToggleIsolate}
        >
          {isIsolated ? <EyeOff size={14} /> : <Eye size={14} />}
          <span>{isIsolated ? 'Exit Isolation' : 'Isolate Component'}</span>
        </button>

        {isStripRelated && (
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={onToggleStrip}
            >
              <Trash2 size={14} />
              <span>{stripInserted ? 'Remove Strip' : 'Insert Strip'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={onReplaceStrip}
              title="Replace with a fresh unused disposable strip"
            >
              <RefreshCw size={14} />
              <span>Replace</span>
            </button>
          </>
        )}
      </div>

      <div className="panel-body">
        <section className="info-section">
          <h3>Function</h3>
          <p>{spec.function}</p>
        </section>

        <section className="info-section">
          <h3>Technical Specifications</h3>
          <dl className="spec-list">
            {spec.specifications.map((item) => (
              <div key={item.label} className="spec-row">
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="info-section">
          <h3>Input &amp; Output</h3>
          <div className="io-grid">
            <div className="io-box">
              <span className="io-label">INPUT</span>
              <p>{spec.inputOutput.input}</p>
            </div>
            <div className="io-box">
              <span className="io-label">OUTPUT</span>
              <p>{spec.inputOutput.output}</p>
            </div>
          </div>
        </section>

        <section className="info-section">
          <h3>Physical &amp; Electrical Connections</h3>
          <ul className="connection-list">
            {spec.connections.map((conn) => (
              <li key={conn}>{conn}</li>
            ))}
          </ul>
        </section>

        {spec.scientificNotes && (
          <section className="scientific-note">
            <strong>Scientific Note:</strong> {spec.scientificNotes}
          </section>
        )}
      </div>
    </aside>
  );
};
